"""Pydantic schemas for DigiKhata API endpoints."""

from __future__ import annotations

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=200)
    password: str = Field(..., min_length=1, max_length=200)


class FirebaseAuthRequest(BaseModel):
    id_token: str = Field(..., min_length=10, max_length=8192)
    shop_name: Optional[str] = Field(default=None, max_length=120)


class ShopkeeperOut(BaseModel):
    id: int
    email: str
    name: str
    shop_name: str


class FirebaseAuthOut(ShopkeeperOut):
    auth_provider: str = "firebase"
    is_new_user: bool = False


class ExtractedItem(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    qty: float = Field(..., gt=0)
    unit: str = Field(default="pcs", max_length=40)
    unit_price: Optional[float] = Field(default=None, ge=0)
    line_total: Optional[float] = Field(default=None, ge=0)


class ExtractionResult(BaseModel):
    raw_text: str
    customer_name: Optional[str] = None
    matched_customer_id: Optional[int] = None
    candidate_customers: list[dict[str, Any]] = Field(default_factory=list)
    type: Literal["order", "payment", "query"]
    credit_or_paid: Literal["credit", "paid", "partial", "n/a"] = "n/a"
    items: list[ExtractedItem] = Field(default_factory=list)
    payment_amount: Optional[float] = Field(default=None, ge=0)
    confidence: float = Field(..., ge=0.0, le=1.0)
    needs_confirmation: bool = True
    confirmation_reasons: list[str] = Field(default_factory=list)
    notes: str = ""
    extractor_mode: str = "fallback"


class ExtractMessageRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    channel: str = Field(default="whatsapp", max_length=40)


class ConfirmMessageRequest(BaseModel):
    intake_id: Optional[int] = None
    raw_text: str = Field(..., min_length=1, max_length=4000)
    customer_id: Optional[int] = None
    new_customer_name: Optional[str] = Field(default=None, max_length=120)
    new_customer_phone: Optional[str] = Field(default=None, max_length=32)
    type: Literal["order", "payment", "query"]
    credit_or_paid: Literal["credit", "paid", "partial", "n/a"] = "credit"
    items: list[ExtractedItem] = Field(default_factory=list)
    payment_amount: Optional[float] = Field(default=None, ge=0)
    note: str = Field(default="", max_length=300)


class PaymentCreateRequest(BaseModel):
    amount: float = Field(..., gt=0)
    note: str = Field(default="Payment received", max_length=300)


class AdjustmentCreateRequest(BaseModel):
    direction: Literal["debit", "credit"]
    amount: float = Field(..., gt=0)
    reason: str = Field(..., min_length=2, max_length=300)


class CustomerCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    phone: Optional[str] = Field(default="", max_length=32)
    aliases: list[str] = Field(default_factory=list)
    notes: str = Field(default="", max_length=300)


class ChatTurnRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    lang: str = Field(default="auto", max_length=16)


class CorrectMemoryRequest(BaseModel):
    memory_id: int = Field(..., ge=1)
    corrected_text: str = Field(..., min_length=1, max_length=2000)


class ForgetSpaceRequest(BaseModel):
    confirmation: str = Field(..., min_length=1, max_length=64)
