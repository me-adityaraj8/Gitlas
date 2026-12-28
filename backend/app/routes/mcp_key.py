"""The key a user gives to an AI app, so that it can use Gitlas's MCP server."""

from fastapi import APIRouter, status

from app.deps import CurrentUser, DbSession
from app.schemas import McpKeyOut, McpKeyStatusOut
from app.security import create_mcp_key, delete_mcp_key

router = APIRouter(prefix="/mcp-key", tags=["mcp"])


# GET /api/mcp-key: key bana hai ya nahi, aur kisi AI app ne use kab istemaal kiya. Key khud kabhi
# nahi bhejta, kyunki server ke paas bhi sirf hash hai.
@router.get("", response_model=McpKeyStatusOut)
def get_key_status(user: CurrentUser) -> McpKeyStatusOut:
    return McpKeyStatusOut(created_at=user.mcp_key_created_at, used_at=user.mcp_key_used_at)


# POST /api/mcp-key: naya key banake ek hi baar dikhata hai. Purana key usi waqt band ho jaata hai.
@router.post("", response_model=McpKeyOut, status_code=status.HTTP_201_CREATED)
def make_key(db: DbSession, user: CurrentUser) -> McpKeyOut:
    return McpKeyOut(key=create_mcp_key(db, user))


# DELETE /api/mcp-key: key hata deta hai, isse saare jude AI apps disconnect ho jaate hain.
@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def remove_key(db: DbSession, user: CurrentUser) -> None:
    delete_mcp_key(db, user)
