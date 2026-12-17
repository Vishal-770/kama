import csv
from datetime import UTC
from io import BytesIO, StringIO

from reportlab.lib.pagesizes import A4
from reportlab.pdfgen.canvas import Canvas
from sqlalchemy import and_, func, select
from sqlalchemy.orm import aliased

from app.models import Account, Entry
from app.services.banking import Rejected

MAX_ROWS = 5000


async def snapshot(db, actor, account_id, period):
    # Subtract all postings since the start (including later periods) from
    # the current balance. This preserves an imported starting balance.
    other = aliased(Entry)
    movement = (
        select(func.coalesce(func.sum(other.amount), 0))
        .where(other.account_id == account_id, other.created_at >= period.start)
        .scalar_subquery()
    )
    rows = (
        await db.execute(
            select(Account.balance - movement, Entry)
            .outerjoin(
                Entry,
                and_(
                    Entry.account_id == Account.id,
                    Entry.created_at.between(period.start, period.end),
                ),
            )
            .where(
                Account.id == account_id,
                Account.owner == actor,
                Account.currency == "INR",
            )
            .order_by(Entry.created_at, Entry.id)
            .limit(MAX_ROWS + 1)
        )
    ).all()
    if not rows:
        raise Rejected(404, "Account not found")
    if len(rows) > MAX_ROWS:
        raise Rejected(422, "Choose a shorter period with at most 5000 entries")
    opening = int(rows[0][0])
    entries = [entry for _, entry in rows if entry]
    return opening, entries, opening + sum(e.amount for e in entries)


def spreadsheet_text(value):
    text = " ".join((value or "").split())
    return "'" + text if text.startswith(("=", "+", "-", "@")) else text


def render_csv(account_id, period, opening, entries, closing):
    output = StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(
        [
            "account_id",
            "from_date",
            "to_date",
            "currency",
            "entry_id",
            "posted_utc",
            "category",
            "description",
            "amount_paise",
            "balance_paise",
        ]
    )
    prefix = [account_id, period.from_date, period.to_date, "INR"]
    writer.writerow(prefix + ["", "", "opening", "", "", opening])
    balance = opening
    for entry in entries:
        balance += entry.amount
        writer.writerow(
            prefix
            + [
                entry.id,
                entry.created_at.astimezone(UTC).isoformat(),
                entry.category,
                spreadsheet_text(entry.description),
                entry.amount,
                balance,
            ]
        )
    writer.writerow(prefix + ["", "", "closing", "", "", closing])
    return output.getvalue().encode("utf-8")


def rupees(paise):
    whole, fraction = divmod(abs(paise), 100)
    return f"{'-' if paise < 0 else ''}{whole:,}.{fraction:02d}"


def render_pdf(account_id, period, opening, entries, closing):
    output = BytesIO()
    pdf = Canvas(output, pagesize=A4)
    pdf.setTitle("Kama account statement")

    def header():
        pdf.setFillColorRGB(0.07, 0.22, 0.23)
        pdf.setFont("Helvetica-Bold", 18)
        pdf.drawString(36, 790, "Kama   /   Account statement")
        pdf.setFont("Helvetica", 10)
        pdf.drawString(
            36,
            768,
            f"Account {account_id}    |    {period.from_date} to {period.to_date} UTC    |    INR",
        )
        pdf.drawRightString(558, 768, f"Page {pdf.getPageNumber()}")
        pdf.line(36, 755, 558, 755)
        pdf.setFont("Helvetica-Bold", 9)
        for x, label in [(36, "Posted (UTC)"), (139, "Entry"), (245, "Category")]:
            pdf.drawString(x, 737, label)
        pdf.drawRightString(425, 737, "Amount")
        pdf.drawRightString(558, 737, "Balance")
        return 715

    y = header()
    pdf.drawString(36, y, "Opening balance")
    pdf.drawRightString(558, y, rupees(opening))
    balance = opening
    for entry in entries:
        if y < 95:
            pdf.showPage()
            y = header()
        y -= 16
        balance += entry.amount
        pdf.setFont("Helvetica", 8)
        pdf.drawString(
            36, y, entry.created_at.astimezone(UTC).strftime("%Y-%m-%d %H:%M")
        )
        pdf.drawString(139, y, str(entry.id))
        pdf.drawString(245, y, entry.category)
        pdf.drawRightString(425, y, rupees(entry.amount))
        pdf.drawRightString(558, y, rupees(balance))
    pdf.line(36, y - 12, 558, y - 12)
    pdf.setFont("Helvetica-Bold", 10)
    pdf.drawString(36, y - 30, "Closing balance")
    pdf.drawRightString(558, y - 30, rupees(closing))
    pdf.save()
    return output.getvalue()
