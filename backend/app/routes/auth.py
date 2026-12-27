from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from datetime import timedelta

from app.database.connection import get_db
from app.models.user import User
from app.schemas.user import PasswordChange, UserCreate, UserEmailUpdate, UserResponse, UserLogin, Token
from app.services.auth_service import get_password_hash, verify_password, create_access_token, ACCESS_TOKEN_EXPIRE_MINUTES
from app.dependencies.auth import get_current_active_user
from app.services.rate_limit import allow_request

router = APIRouter()

@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(user: UserCreate, request: Request, db: Session = Depends(get_db)):
    if not allow_request(f"register-ip:{request.client.host if request.client else 'unknown'}", limit=5):
        raise HTTPException(status_code=429, detail="Registration limit reached. Try again in a minute.")
    # Check if user exists
    db_user = db.query(User).filter(
        (User.email == user.email) | (User.username == user.username)
    ).first()
    
    if db_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email or username already registered"
        )
        
    hashed_password = get_password_hash(user.password)
    
    new_user = User(
        email=user.email,
        username=user.username,
        hashed_password=hashed_password
    )
    
    try:
        db.add(new_user)
        db.commit()
        db.refresh(new_user)
        return new_user
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Database integrity error during registration"
        )

@router.post("/login", response_model=Token)
def login(user_credentials: UserLogin, request: Request, db: Session = Depends(get_db)):
    if not allow_request(f"login-ip:{request.client.host if request.client else 'unknown'}", limit=10):
        raise HTTPException(status_code=429, detail="Login limit reached. Try again in a minute.")
    identifier = user_credentials.username.strip()
    user = db.query(User).filter(
        or_(User.username == identifier, User.email == identifier)
    ).first()
    
    if not user or not verify_password(user_credentials.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
        
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.username}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer"}

@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_active_user)):
    return current_user


@router.patch("/me", response_model=UserResponse)
def update_me(
    updates: UserEmailUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    email = updates.email.strip().lower()
    existing = db.query(User).filter(func.lower(User.email) == email, User.id != current_user.id).first()
    if existing:
        raise HTTPException(status_code=409, detail="That email address is already in use.")
    current_user.email = email
    try:
        db.commit()
        db.refresh(current_user)
        return current_user
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="That email address is already in use.")


@router.post("/change-password")
def change_password(
    request: PasswordChange,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_active_user),
):
    if not verify_password(request.current_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    if verify_password(request.new_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Choose a new password different from your current password.")
    current_user.hashed_password = get_password_hash(request.new_password)
    db.commit()
    return {"detail": "Password updated successfully."}

