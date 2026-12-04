import hashlib
import hmac
import re
import secrets

SCRYPT_N, SCRYPT_R, SCRYPT_P, KEY_LEN = 16384, 8, 1, 64
MIN_PASSWORD = 8
USERNAME = re.compile(r"[a-z0-9._-]{2,32}")


def _scrypt(password: str, salt: bytes, length: int) -> bytes:
    """Derive a scrypt key."""
    return hashlib.scrypt(password.encode(), salt=salt, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P, dklen=length)


def hash_password(password: str) -> str:
    """Hash a password as scrypt$salt$hash."""
    salt = secrets.token_bytes(16)
    return f"scrypt${salt.hex()}${_scrypt(password, salt, KEY_LEN).hex()}"


def verify_password(password: str, stored: str | None) -> bool:
    """Check a password against a stored scrypt hash in constant time."""
    parts = str(stored).split("$")
    if len(parts) != 3 or parts[0] != "scrypt" or not parts[1] or not parts[2]:
        return False
    expected = bytes.fromhex(parts[2])
    return hmac.compare_digest(_scrypt(password, bytes.fromhex(parts[1]), len(expected)), expected)


DUMMY_HASH = hash_password(secrets.token_hex(16))


def token_hash(token: str) -> str:
    """Return the sha256 hex digest stored instead of a token."""
    return hashlib.sha256(token.encode()).hexdigest()


def check_password(password) -> str | None:
    """Return a message if the password is too short."""
    if len(str(password or "")) < MIN_PASSWORD:
        return f"Use a password of at least {MIN_PASSWORD} characters"
    return None


def check_new_user(username, password) -> str | None:
    """Return a message if the username or password is not allowed."""
    if not USERNAME.fullmatch(username or ""):
        return "Usernames use small letters, numbers, dot, dash or underscore (2–32 characters)"
    return check_password(password)
