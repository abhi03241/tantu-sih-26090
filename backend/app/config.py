import os
from dotenv import load_dotenv

# Load .env file from project root or current working directory
load_dotenv()
load_dotenv(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))


class Settings:
    PROJECT_NAME: str = "ShilpVani - Artisans Market Linkage & Smart Cataloging API"
    VERSION: str = "1.0.0"
    SIH_PROBLEM_STATEMENT: str = "26090 - AI-Driven Market Linkage for Marginalized Artisans"
    
    # Server configuration
    HOST: str = os.getenv("HOST", "0.0.0.0")
    PORT: int = int(os.getenv("PORT", "8000"))
    DEBUG: bool = os.getenv("DEBUG", "True").lower() == "true"
    ENVIRONMENT: str = os.getenv("ENVIRONMENT", "development").lower()
    # Demo seeding is explicit; application startup never seeds or cleans data.
    SEED_DEMO_DATA: bool = os.getenv("SEED_DEMO_DATA", "false").lower() == "true"

    # Mock AI toggle (Crucial for SIH demo resilience)
    MOCK_AI: bool = os.getenv("MOCK_AI", "true").lower() == "true"
    
    # Prototype persistence. Anchor relative paths to PROJECT_ROOT so execution
    # from any working directory resolves reliably to the same canonical storage.
    PROJECT_ROOT: str = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

    _db_path_env = os.getenv("DATABASE_PATH", os.path.join(os.path.dirname(__file__), "..", "tantu.db"))
    DATABASE_PATH: str = _db_path_env if os.path.isabs(_db_path_env) else os.path.abspath(os.path.join(PROJECT_ROOT, _db_path_env))

    _uploads_dir_env = os.getenv("UPLOADS_DIR", os.path.join(os.path.dirname(__file__), "..", "uploads"))
    UPLOADS_DIR: str = _uploads_dir_env if os.path.isabs(_uploads_dir_env) else os.path.abspath(os.path.join(PROJECT_ROOT, _uploads_dir_env))

    _enhanced_dir_env = os.getenv("ENHANCED_IMAGES_DIR", os.path.join(os.path.dirname(__file__), "..", "..", "data", "enhanced"))
    ENHANCED_IMAGES_DIR: str = _enhanced_dir_env if os.path.isabs(_enhanced_dir_env) else os.path.abspath(os.path.join(PROJECT_ROOT, _enhanced_dir_env))
    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv("CORS_ORIGINS", "*").split(",")
        if origin.strip()
    ]


settings = Settings()
