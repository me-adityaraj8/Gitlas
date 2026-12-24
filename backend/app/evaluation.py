"""Measure how well Gitlas finds the right code, on a fixed question set.

Usage, from backend/ (the repository must already be indexed in the local database,
for example by adding it in the app):

    uv run python -m app.evaluation                   # retrieval only, no AI calls
    uv run python -m app.evaluation --answers         # also ask the AI model every question

Retrieval metrics, computed per mode (keyword, semantic, hybrid):
- Hit@K: share of questions where a relevant file appears in the top K files.
- MRR: mean of 1 / (rank of the first relevant file); 0 when none is found.
Answer metrics (with --answers): how often answers cite a relevant file, the share of
answers marked as having insufficient evidence, latency and token usage. Answer
relevance needs a human: the answers are saved in the results file for review.

Modes that can't run (no embeddings key, no embeddings stored) are reported as skipped.
Nothing is estimated: every number comes from this run.
"""

import argparse
import json
import statistics
import time
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import select

from app.db import SessionLocal
from app.models import Repository
from app.providers import get_embedder, get_llm
from app.rag import answer_question
from app.search import has_embeddings, search

QUESTIONS_FILE = Path(__file__).resolve().parents[1] / "eval" / "questions.json"
RESULTS_DIR = Path(__file__).resolve().parents[1] / "eval" / "results"
K_VALUES = (1, 3, 5, 10)
TOP_HITS = 20  # chunks retrieved per question before collapsing them into files


# Chunks ki ranked list ko files ki ranked list mein badalta hai: har file apni sabse achhi rank pe
# ek hi baar aati hai. Metrics files pe naape jaate hain, chunks pe nahi.
def ranked_files(paths: list[str]) -> list[str]:
    """Collapse ranked chunk paths into ranked files, keeping each file's best rank."""
    seen: list[str] = []
    for path in paths:
        if path not in seen:
            seen.append(path)
    return seen


# Batata hai ki pehli sahi (relevant) file kis rank pe aayi; na aaye toh None. Hit@K aur MRR isi
# number se bante hain.
def first_relevant_rank(files: list[str], relevant: set[str]) -> int | None:
    """1-based rank of the first relevant file, or None if none was returned."""
    for rank, path in enumerate(files, start=1):
        if path in relevant:
            return rank
    return None


# Saare sawaalon ki ranks se Hit@1/3/5/10 aur MRR nikaalta hai. Yahi numbers batate hain ki search
# sahi code dhoondh pa raha hai ya nahi.
def retrieval_metrics(ranks: list[int | None]) -> dict:
    """Hit@K and MRR from the first-relevant rank of each question."""
    total = len(ranks)
    metrics = {
        f"hit@{k}": sum(1 for rank in ranks if rank is not None and rank <= k) / total
        for k in K_VALUES
    }
    metrics["mrr"] = sum(1 / rank for rank in ranks if rank is not None) / total
    return metrics


# Values ka diya gaya percentile (jaise p95) nikaalta hai, latency report ke liye.
def percentile(values: list[float], share: float) -> float:
    ordered = sorted(values)
    index = min(len(ordered) - 1, round(share * (len(ordered) - 1)))
    return ordered[index]


# Har sawaal pe ek mode (keyword, semantic ya hybrid) ki search chalata hai, rank aur time note
# karta hai. Mode na chal sake toh use "skipped" bata deta hai, koi number ghadta nahi.
def evaluate_retrieval(db, repo: Repository, questions: list[dict], mode: str, embedder) -> dict:
    ranks, latencies, details = [], [], []
    for item in questions:
        started = time.perf_counter()
        outcome = search(db, repo.id, item["question"], mode, embedder, limit=TOP_HITS)
        latencies.append((time.perf_counter() - started) * 1000)
        if outcome.mode != mode:
            return {"skipped": outcome.notice or f"{mode} search is not available"}
        files = ranked_files([hit.path for hit in outcome.hits])
        rank = first_relevant_rank(files, set(item["relevant"]))
        ranks.append(rank)
        details.append({"id": item["id"], "rank": rank, "top_files": files[:5]})
    return {
        **retrieval_metrics(ranks),
        "latency_ms_p50": round(statistics.median(latencies), 1),
        "latency_ms_p95": round(percentile(latencies, 0.95), 1),
        "questions": details,
    }


# Har sawaal model se poochta hai aur dekhta hai ki jawab sahi file cite karta hai ya nahi, kitna
# time aur kitne tokens lage. Har sawaal ek model request hai, isliye free tier pe soch ke chalao.
def evaluate_answers(db, repo: Repository, questions: list[dict], llm, embedder) -> dict:
    rows = []
    for item in questions:
        answer = answer_question(db, repo, item["question"], [], llm, embedder)
        if answer.model is None and answer.evidence is None:  # only the matching code
            raise SystemExit("Every AI model is busy or out of requests. Run this again later.")
        cited = {citation["path"] for citation in answer.citations}
        relevant = set(item["relevant"])
        rows.append(
            {
                "id": item["id"],
                "question": item["question"],
                "model": answer.model,
                "answer": answer.text,
                "evidence": answer.evidence,
                "cited_files": sorted(cited),
                "cites_relevant_file": bool(cited & relevant),
                "citations": len(answer.citations),
                "relevant_citations": sum(1 for c in answer.citations if c["path"] in relevant),
                "latency_ms": answer.latency_ms,
                "input_tokens": answer.input_tokens or 0,
                "output_tokens": answer.output_tokens or 0,
            }
        )
    total_citations = sum(row["citations"] for row in rows)
    insufficient = sum(1 for row in rows if row["evidence"] == "insufficient")
    latencies = [row["latency_ms"] for row in rows]
    return {
        "answers_citing_a_relevant_file": sum(r["cites_relevant_file"] for r in rows) / len(rows),
        "citation_precision": (
            sum(r["relevant_citations"] for r in rows) / total_citations if total_citations else 0
        ),
        "insufficient_evidence_rate": insufficient / len(rows),
        "latency_ms_p50": statistics.median(latencies),
        "latency_ms_p95": percentile(latencies, 0.95),
        "input_tokens_avg": round(statistics.mean(r["input_tokens"] for r in rows)),
        "output_tokens_avg": round(statistics.mean(r["output_tokens"] for r in rows)),
        "models": sorted({row["model"] for row in rows if row["model"]}),
        "answers": rows,
    }


# Results ko terminal mein Markdown table ki tarah chhaapta hai, taaki docs mein seedha copy ho
# sake.
def print_summary(results: dict) -> None:
    print(f"\n{results['repository']} at {results['commit'][:7]}, {results['questions']} questions")
    print("\n| Mode | Hit@1 | Hit@3 | Hit@5 | Hit@10 | MRR | p50 ms | p95 ms |")
    print("|---|---|---|---|---|---|---|---|")
    for mode, data in results["retrieval"].items():
        if "skipped" in data:
            print(f"| {mode} | skipped: {data['skipped']} |||||||")
            continue
        cells = [f"{data[f'hit@{k}']:.2f}" for k in K_VALUES] + [f"{data['mrr']:.3f}"]
        cells += [str(data["latency_ms_p50"]), str(data["latency_ms_p95"])]
        print(f"| {mode} | " + " | ".join(cells) + " |")
    if "answers" in results:
        a = results["answers"]
        print(
            f"\nAnswers: {a['answers_citing_a_relevant_file']:.2f} cite a relevant file, "
            f"citation precision {a['citation_precision']:.2f}, "
            f"insufficient evidence {a['insufficient_evidence_rate']:.2f}, "
            f"p50 {a['latency_ms_p50']} ms, p95 {a['latency_ms_p95']} ms, "
            f"tokens in/out {a['input_tokens_avg']}/{a['output_tokens_avg']}"
        )


# Local database mein "owner/name" ka sabse naya indexed repo dhoondhta hai. Dono evaluation scripts
# isi pe chalte hain; na mile toh batata hai ki pehle app mein index karo.
def find_indexed(db, full_name: str) -> Repository:
    owner, name = full_name.split("/")
    repo = db.scalar(
        select(Repository)
        .where(Repository.owner == owner, Repository.name == name, Repository.status == "ready")
        .order_by(Repository.indexed_at.desc())
    )
    if repo is None:
        raise SystemExit(f"Index {full_name} in the app first, then run this again.")
    return repo


# Command line ka entry point: questions.json padhta hai, indexed repo dhoondhta hai, teeno search
# modes (aur --answers pe jawab bhi) naapta hai, aur results ki JSON file eval/results mein save
# karta hai.
def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--answers", action="store_true", help="also ask the AI model every question"
    )
    args = parser.parse_args()

    spec = json.loads(QUESTIONS_FILE.read_text())
    questions = spec["questions"]
    embedder = get_embedder()

    with SessionLocal() as db:
        repo = find_indexed(db, spec["repository"])

        results = {
            "repository": spec["repository"],
            "commit": repo.commit_sha,
            "ran_at": datetime.now(UTC).isoformat(timespec="seconds"),
            "questions": len(questions),
            "embeddings": has_embeddings(db, repo.id) and embedder is not None,
            "retrieval": {
                mode: evaluate_retrieval(db, repo, questions, mode, embedder)
                for mode in ("keyword", "semantic", "hybrid")
            },
        }
        if args.answers:
            llm = get_llm()
            if llm is None:
                raise SystemExit("--answers needs an AI model key (see the README).")
            results["answers"] = evaluate_answers(db, repo, questions, llm, embedder)

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.fromisoformat(results["ran_at"]).strftime("%Y-%m-%d-%H%M%S")
    path = RESULTS_DIR / f"{stamp}-{spec['repository'].replace('/', '-')}.json"
    path.write_text(json.dumps(results, indent=2))
    print_summary(results)
    print(f"\nFull results: {path}")


if __name__ == "__main__":
    main()
