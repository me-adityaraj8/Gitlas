"""Conversations with the assistant about one repository, including follow-ups."""

import logging
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.deps import CurrentUser, DbSession
from app.embeddings import Embedder
from app.llm import LLM, LLMError
from app.models import Conversation, Message, Repository, User
from app.providers import get_embedder, get_llm
from app.rag import answer_question
from app.routes.repositories import get_owned_repository
from app.schemas import (
    ConversationIn,
    ConversationOut,
    ConversationSummaryOut,
    ExchangeOut,
    MessageOut,
    QuestionIn,
)
from app.usage import check_question_quota

logger = logging.getLogger("gitlas.assistant")
router = APIRouter(prefix="/conversations", tags=["conversations"])

LLMDep = Annotated[LLM | None, Depends(get_llm)]
EmbedderDep = Annotated[Embedder | None, Depends(get_embedder)]


def require_llm(llm: LLM | None) -> LLM:
    if llm is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "The assistant is off because the server has no AI model key "
            "(GEMINI_API_KEY, GROQ_API_KEY or ANTHROPIC_API_KEY).",
        )
    return llm


def require_ready(repo: Repository) -> None:
    if repo.status != "ready":
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This repository isn't ready yet. Wait for indexing to finish.",
        )


def _owned_conversation(db: Session, user: User, conversation_id: int) -> Conversation:
    conversation = db.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found.")
    return conversation


def _messages(db: Session, conversation_id: int) -> list[Message]:
    return list(
        db.scalars(
            select(Message).where(Message.conversation_id == conversation_id).order_by(Message.id)
        )
    )


def _ask(
    db: Session,
    conversation: Conversation,
    repo: Repository,
    question: str,
    llm: LLM,
    embedder: Embedder | None,
) -> ExchangeOut:
    previous = _messages(db, conversation.id)
    try:
        answer = answer_question(db, repo, question, previous, llm, embedder)
    except LLMError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(exc)) from None

    asked = Message(conversation_id=conversation.id, role="user", content=question, citations=[])
    answered = Message(
        conversation_id=conversation.id,
        role="assistant",
        content=answer.text,
        citations=answer.citations,
        evidence=answer.evidence,
        retrieval=answer.retrieval,
        model=answer.model,
        input_tokens=answer.input_tokens,
        output_tokens=answer.output_tokens,
        latency_ms=answer.latency_ms,
    )
    db.add_all([asked, answered])
    conversation.updated_at = datetime.now(UTC)
    db.commit()
    logger.info(
        "answer repo=%s mode=%s sources=%s evidence=%s tokens=%s/%s latency=%sms",
        repo.full_name,
        answer.retrieval.get("mode"),
        len(answer.retrieval.get("sources", [])),
        answer.evidence,
        answer.input_tokens,
        answer.output_tokens,
        answer.latency_ms,
    )
    return ExchangeOut(
        conversation=ConversationSummaryOut.model_validate(conversation),
        question=MessageOut.model_validate(asked),
        answer=MessageOut.model_validate(answered),
    )


@router.post("", status_code=status.HTTP_201_CREATED)
def create_conversation(
    body: ConversationIn,
    db: DbSession,
    user: CurrentUser,
    llm: LLMDep,
    embedder: EmbedderDep,
) -> ExchangeOut | ConversationOut:
    """Start a conversation. With a question, it is answered right away."""
    repo = get_owned_repository(db, user, body.repository_id)
    question = (body.question or "").strip()
    if question:
        llm = require_llm(llm)
        require_ready(repo)
        check_question_quota(db, user)
    title = " ".join(question.split())[:80] or "New conversation"
    conversation = Conversation(user_id=user.id, repository_id=repo.id, title=title)
    db.add(conversation)
    db.flush()
    if question:
        return _ask(db, conversation, repo, question, llm, embedder)
    db.commit()
    return ConversationOut(
        **ConversationSummaryOut.model_validate(conversation).model_dump(), messages=[]
    )


@router.get("", response_model=list[ConversationSummaryOut])
def list_conversations(
    db: DbSession,
    user: CurrentUser,
    repository_id: Annotated[int | None, Query()] = None,
) -> list[Conversation]:
    query = select(Conversation).where(Conversation.user_id == user.id)
    if repository_id is not None:
        query = query.where(Conversation.repository_id == repository_id)
    return list(db.scalars(query.order_by(Conversation.updated_at.desc()).limit(200)))


@router.get("/{conversation_id}", response_model=ConversationOut)
def get_conversation(conversation_id: int, db: DbSession, user: CurrentUser) -> ConversationOut:
    conversation = _owned_conversation(db, user, conversation_id)
    return ConversationOut(
        **ConversationSummaryOut.model_validate(conversation).model_dump(),
        messages=[MessageOut.model_validate(m) for m in _messages(db, conversation.id)],
    )


@router.post("/{conversation_id}/messages", response_model=ExchangeOut)
def ask(
    conversation_id: int,
    body: QuestionIn,
    db: DbSession,
    user: CurrentUser,
    llm: LLMDep,
    embedder: EmbedderDep,
) -> ExchangeOut:
    conversation = _owned_conversation(db, user, conversation_id)
    llm = require_llm(llm)
    repo = get_owned_repository(db, user, conversation.repository_id)
    require_ready(repo)
    check_question_quota(db, user)
    if conversation.title == "New conversation":
        conversation.title = " ".join(body.question.split())[:80]
    return _ask(db, conversation, repo, body.question, llm, embedder)


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(conversation_id: int, db: DbSession, user: CurrentUser) -> Response:
    db.delete(_owned_conversation(db, user, conversation_id))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
