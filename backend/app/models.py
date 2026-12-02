from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


def utcnow():
    return datetime.now(timezone.utc)


class Post(BaseModel):
    model_config = ConfigDict(extra='forbid')
    kind: Literal['donor', 'recipient']
    name: str = Field(min_length=2, max_length=100)
    item: str = Field(min_length=2, max_length=160)
    category: Literal['food', 'material'] = 'food'
    quantity_kg: float = Field(gt=0, le=10000)
    expires_at: datetime
    perishability: float = Field(default=0.7, ge=0, le=1)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    tags: list[str] = Field(default_factory=list, max_length=16)
    requirements: list[str] = Field(default_factory=list, max_length=16)

    @field_validator('expires_at')
    @classmethod
    def future(cls, value):
        if value.tzinfo is None:
            raise ValueError('Use an ISO timestamp with a timezone.')
        if value <= utcnow():
            raise ValueError('Availability must end in the future.')
        return value

    @field_validator('name', 'item')
    @classmethod
    def clean_text(cls, value):
        value = value.strip()
        if len(value) < 2:
            raise ValueError('Enter at least two visible characters.')
        return value

    @field_validator('tags', 'requirements')
    @classmethod
    def clean_tags(cls, values):
        if any(not v.strip() or len(v) > 40 for v in values):
            raise ValueError('Tags must contain 1–40 characters.')
        return sorted(set(v.strip().lower() for v in values))


class OptimizeRequest(BaseModel):
    start_lat: float = Field(default=37.7749, ge=-90, le=90)
    start_lng: float = Field(default=-122.4194, ge=-180, le=180)
    capacity_kg: float = Field(default=150, gt=0, le=10000)
    speed_kmh: float = Field(default=24, ge=5, le=100)
    max_minutes: float = Field(default=180, gt=0, le=1440)


class SortCheck(BaseModel):
    participant: str = Field(min_length=2, max_length=50)
    sample_id: str
    profile: str
    chosen_stream: str

    @field_validator('participant')
    @classmethod
    def participant_name(cls, value):
        if len(value.strip()) < 2:
            raise ValueError('Enter at least two visible characters.')
        return value.strip()

