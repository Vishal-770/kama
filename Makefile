.DEFAULT_GOAL := help
.PHONY: test help setup install dev db-up db-down db-logs db-shell db-clear migration migrate rollback current history check sql seed-rich-profiles
ALEMBIC = cd backend && uv run --locked alembic
export msg

help: ## List available commands
	@awk -F ':.*## ' '/^[a-z-]+:.*## / {printf "  %-14s %s\n", $$1, $$2}' Makefile

.env:
	@umask 077; password=$$(openssl rand -hex 24) && key=$$(openssl rand -hex 32) && sed -e "s/^POSTGRES_PASSWORD=$$/POSTGRES_PASSWORD=$$password/" -e "s/^JWT_SECRET=$$/JWT_SECRET=$$key/" .env.example > $@

setup: install db-up ## Install dependencies, start PostgreSQL and apply migrations
	@grep -q '^JWT_SECRET=' .env || { key=$$(openssl rand -hex 32) && printf '\nJWT_SECRET=%s\n' "$$key" >> .env; }
	$(MAKE) migrate

install: ## Sync backend dependencies
	cd backend && uv sync --locked

dev: ## Start the FastAPI development server
	cd backend && uv run --locked fastapi dev

db-up: .env ## Start PostgreSQL and wait for readiness
	docker compose up -d --wait postgres

db-down: ## Stop PostgreSQL and retain data
	docker compose down

db-logs: ## Follow database logs
	docker compose logs -f postgres

db-shell: ## Open psql in the development database
	docker compose exec postgres sh -c 'exec psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"'

db-clear: ## Erase local app data and reset IDs with CONFIRM=yes
	@test "$(CONFIRM)" = yes || { echo 'This deletes all local app data. Run make db-clear CONFIRM=yes to proceed.'; exit 1; }
	docker compose exec -T postgres sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"' < backend/scripts/clear_data.sql

migration: ## Generate a migration with msg="describe the change"
	@test -n "$$msg" || { echo 'Provide msg="describe the change"'; exit 1; }
	$(ALEMBIC) revision --autogenerate -m "$$msg"

migrate: ## Apply pending migrations
	$(ALEMBIC) upgrade head

rollback: ## Undo one migration (can delete data)
	$(ALEMBIC) downgrade -1

current: ## Show the applied revision
	$(ALEMBIC) current

history: ## List migrations
	$(ALEMBIC) history

check: ## Check the database against the ORM models
	$(ALEMBIC) check

sql: ## Print SQL from an empty schema to head
	@$(ALEMBIC) upgrade head --sql

seed-rich-profiles: ## Seed rich demo customer profiles
	cd backend && uv run --locked python scripts/seed_rich_profiles.py

test: ## Run integration tests against the configured migrated database
	cd backend && uv run --locked python -m pytest -q
