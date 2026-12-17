from io import BytesIO

from fastapi import APIRouter, HTTPException, Response, UploadFile
from PIL import Image, ImageOps
from sqlalchemy import select, update
from starlette.concurrency import run_in_threadpool

from app.dependencies.auth import DB, Current
from app.models import User
from app.views.users import ProfileUpdate, UserProfile

router = APIRouter(prefix="/users/me", tags=["profiles"])
MAX_UPLOAD = 2 * 1024 * 1024


async def profile(db, username):
    user, has_avatar = (
        await db.execute(
            select(User, User.avatar.is_not(None)).where(User.username == username)
        )
    ).one()
    return UserProfile(
        username=user.username,
        email=user.email,
        created_at=user.created_at,
        full_name=user.full_name,
        phone_number=user.phone_number,
        updated_at=user.updated_at,
        avatar_url="/users/me/avatar" if has_avatar else None,
    )


@router.get("", response_model=UserProfile)
async def get_profile(current: Current, db: DB):
    return await profile(db, current.username)


@router.patch("", response_model=UserProfile)
async def edit_profile(body: ProfileUpdate, current: Current, db: DB):
    await db.execute(
        update(User)
        .where(User.username == current.username)
        .values(**body.model_dump(exclude_unset=True))
    )
    await db.commit()
    return await profile(db, current.username)


def normalize_image(raw, content_type):
    try:
        with Image.open(BytesIO(raw), formats=("JPEG", "PNG")) as image:
            if (
                Image.MIME[image.format] != content_type
                or image.width * image.height > 12_000_000
                or getattr(image, "is_animated", False)
            ):
                raise ValueError
            image.thumbnail((512, 512))
            clean = ImageOps.exif_transpose(image).convert("RGB")
            output = BytesIO()
            clean.save(output, format="JPEG", quality=88)
            return output.getvalue()
    except OSError, ValueError, SyntaxError, Image.DecompressionBombError:
        raise HTTPException(
            415, "Provide a valid static JPEG or PNG up to 12 megapixels"
        ) from None


@router.post("/avatar", response_model=UserProfile)
async def upload(file: UploadFile, current: Current, db: DB):
    raw = await file.read(MAX_UPLOAD + 1)
    if len(raw) > MAX_UPLOAD:
        raise HTTPException(413, "Avatar exceeds 2 MiB")
    content = await run_in_threadpool(normalize_image, raw, file.content_type)
    await db.execute(
        update(User).where(User.username == current.username).values(avatar=content)
    )
    await db.commit()
    return await profile(db, current.username)


@router.get(
    "/avatar", response_class=Response, responses={200: {"content": {"image/jpeg": {}}}}
)
async def avatar(current: Current, db: DB):
    data = await db.scalar(select(User.avatar).where(User.username == current.username))
    if not data:
        raise HTTPException(404, "No avatar")
    return Response(
        data, media_type="image/jpeg", headers={"Cache-Control": "private, no-store"}
    )
