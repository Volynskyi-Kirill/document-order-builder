.DEFAULT_GOAL := help
.PHONY: help index index-dry

help:
	@printf '%s\n' \
		'make index      Scan, validate, and synchronize the archive with PostgreSQL' \
		'make index-dry  Preview the synchronization without saving changes' \
		'make help       Show available commands'

index-dry: INDEX_FLAGS := --dry-run
# Keep snapshot publication in the same order as database imports in this checkout.
index index-dry:
	@flock Makefile npm run --silent import:index -- --scan-archive $(INDEX_FLAGS)
