import uvicorn

from app.core.config import get_settings
from app.factory import create_app

if __name__ == "__main__":
    uvicorn.run(create_app(), host="127.0.0.1", port=get_settings().port)
