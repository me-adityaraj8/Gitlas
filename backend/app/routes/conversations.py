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
from app.usage import check_question_quota, record_usage

logger = logging.getLogger("gitlas.assistant")
router = APIRouter(prefix="/conversations", tags=["conversations"])

LLMDep = Annotated[LLM | None, Depends(get_llm)]
EmbedderDep = Annotated[Embedder | None, Depends(get_embedder)]


# Model ki key na ho toh 503 aur saaf message deta hai ki assistant kyun band hai. Har AI wala route
# model use karne se pehle yahi check karta hai.
def require_llm(llm: LLM | None) -> LLM:
    if llm is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "The assistant is off because the server has no AI model key "
            "(GEMINI_API_KEY, GROQ_API_KEY or ANTHROPIC_API_KEY).",
        )
    return llm


# Repo ki indexing abhi poori nahi hui toh 409 deta hai, kyunki adhoore index pe sawaal ka jawab
# galat hota.
def require_ready(repo: Repository) -> None:
    if repo.status != "ready":
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This repository isn't ready yet. Wait for indexing to finish.",
        )


# Conversation laata hai aur check karta hai ki isi user ki hai. Kisi aur ki ho toh bhi "not found"
# bolta hai, taaki doosre users ka data na dikhe.
def _owned_conversation(db: Session, user: User, conversation_id: int) -> Conversation:
    conversation = db.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found.")
    return conversation


# Ek conversation ke saare messages purane se naye order mein laata hai.
def _messages(db: Session, conversation_id: int) -> list[Message]:
    return list(
        db.scalars(
            select(Message).where(Message.conversation_id == conversation_id).order_by(Message.id)
        )
    )


# Ek sawaal ka poora kaam: pichhle messages ke saath answer_question chalata hai, sawaal aur jawab
# dono DB mein save karta hai, aur tokens/time log karta hai. Model fail ho toh 502 aur kuch save
# nahi hota.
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
    if answer.model is not None:  # an answer no model wrote is free
        record_usage(db, conversation.user_id, "question")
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


# POST /api/conversations: nayi conversation banata hai. Saath mein sawaal ho toh limits check karke
# turant jawab bhi deta hai; title sawaal ke pehle 80 characters se banta hai.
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


# GET /api/conversations: user ki conversations, haal mein update hui pehle. repository_id do toh
# sirf us repo ki.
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


# GET /api/conversations/{id}: ek conversation aur uske saare messages, sirf apne user ke liye.
@router.get("/{conversation_id}", response_model=ConversationOut)
def get_conversation(conversation_id: int, db: DbSession, user: CurrentUser) -> ConversationOut:
    conversation = _owned_conversation(db, user, conversation_id)
    return ConversationOut(
        **ConversationSummaryOut.model_validate(conversation).model_dump(),
        messages=[MessageOut.model_validate(m) for m in _messages(db, conversation.id)],
    )


# POST /api/conversations/{id}/messages: purani conversation mein follow-up sawaal. Model, repo
# ready hai ya nahi, aur daily limit check karke _ask chalata hai.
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


# DELETE /api/conversations/{id}: conversation aur uske messages mita deta hai (sirf apni).
@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_conversation(conversation_id: int, db: DbSession, user: CurrentUser) -> Response:
    db.delete(_owned_conversation(db, user, conversation_id))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
