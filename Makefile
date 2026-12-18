PYTHON ?= .venv/bin/python

.PHONY: install train run test

install:
	python3 -m venv .venv
	.venv/bin/pip install -r requirements.txt

train:
	$(PYTHON) backend/scripts/run_pipeline.py --force

run:
	set -a; [ -f .env ] && . ./.env; set +a; cd backend && ../.venv/bin/uvicorn app.main:app --port 8000

test:
	.venv/bin/pytest
