import click
from flask import current_app

from .extensions import db
from .models import User
from .seed import seed_scenarios
from .utils.validation import validate_password


def _ensure_admin(email: str | None, password: str | None, full_name: str | None = None):
    email = (email or "").strip().lower()
    if not email or not password:
        click.echo("ADMIN_EMAIL/ADMIN_PASSWORD не заданы — администратор не создан.")
        return None

    error = validate_password(password)
    if error:
        raise click.ClickException(f"Пароль администратора не соответствует политике: {error}")

    existing = User.query.filter_by(email=email).first()
    if existing:
        click.echo(f"Пользователь {email} уже существует (роль: {existing.role}).")
        return existing

    user = User(email=email, full_name=full_name or "Администратор", role="admin")
    user.set_password(password)
    db.session.add(user)
    db.session.commit()
    click.echo(f"Администратор {email} создан.")
    return user


@click.command("init-db")
def init_db_command():
    """Создаёт таблицы и первого администратора из переменных окружения."""
    db.create_all()
    seed_scenarios()
    click.echo("Схема базы данных готова, демо-сценарии загружены.")
    _ensure_admin(
        current_app.config.get("ADMIN_EMAIL"),
        current_app.config.get("ADMIN_PASSWORD"),
        current_app.config.get("ADMIN_FULL_NAME"),
    )


@click.command("create-admin")
@click.option("--email", prompt="Email")
@click.option("--password", prompt="Пароль", hide_input=True, confirmation_prompt=True)
@click.option("--full-name", default="Администратор", prompt="Имя")
def create_admin_command(email: str, password: str, full_name: str):
    """Создаёт администратора вручную."""
    db.create_all()
    _ensure_admin(email, password, full_name)


def register_cli(app) -> None:
    app.cli.add_command(init_db_command)
    app.cli.add_command(create_admin_command)
