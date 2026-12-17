.DEFAULT_GOAL := help
.PHONY: help index index-dry index-full index-setup

help:
	@printf '%s\n' \
		'make index-setup Install local document readers (once on Ubuntu/WSL)' \
		'make index      Scan, validate, and synchronize the archive with PostgreSQL' \
		'make index-dry  Preview the synchronization without saving changes' \
		'make index-full Re-extract all files and synchronize' \
		'make help       Show available commands'

index-setup:
	bash scripts/setup-index.sh

index-dry: INDEX_FLAGS := --dry-run
# Keep snapshot publication in the same order as database imports in this checkout.
index-full: INDEX_FLAGS := --full
index index-dry index-full:
	@flock Makefile npm run --silent import:index -- --scan-archive $(INDEX_FLAGS)
