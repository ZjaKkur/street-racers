PREFIX ?= /usr
DESTDIR ?=
PYTHON ?= /usr/bin/python3
NPM ?= npm
FORCE_BUILD ?= 0

APP_DIR := $(DESTDIR)$(PREFIX)/share/street-racers
BIN_DIR := $(DESTDIR)$(PREFIX)/bin
DESKTOP_DIR := $(DESTDIR)$(PREFIX)/share/applications
ICON_DIR := $(DESTDIR)$(PREFIX)/share/icons/hicolor/scalable/apps

.PHONY: build run run-web test install uninstall

build:
	@needs_build=0; \
	if [ ! -f dist/index.html ] || [ "$(FORCE_BUILD)" = "1" ]; then \
		needs_build=1; \
	elif [ -n "$$(find index.html package.json vite.config.js src public -newer dist/index.html -print -quit 2>/dev/null)" ]; then \
		needs_build=1; \
	fi; \
	if [ "$$needs_build" = "1" ]; then \
		if [ ! -d node_modules ]; then \
			$(NPM) ci --no-audit --no-fund || $(NPM) install --no-audit --no-fund; \
		fi; \
		$(NPM) run build; \
	fi

run: build
	$(PYTHON) bin/street-racers

run-web:
	$(NPM) run dev

test:
	PYTHONPATH=arch $(PYTHON) -m unittest discover -s tests -v
	node scripts/verify_tracks.mjs

install: build
	install -d "$(APP_DIR)/street_racers_arch"
	install -Dm644 arch/street_racers_arch/*.py "$(APP_DIR)/street_racers_arch/"
	install -d "$(APP_DIR)/app"
	cp -r dist/. "$(APP_DIR)/app/"
	install -Dm755 bin/street-racers "$(BIN_DIR)/street-racers"
	install -Dm644 assets/street-racers.desktop "$(DESKTOP_DIR)/street-racers.desktop"
	install -Dm644 assets/street-racers.svg "$(ICON_DIR)/street-racers.svg"

uninstall:
	rm -f "$(BIN_DIR)/street-racers"
	rm -f "$(DESKTOP_DIR)/street-racers.desktop"
	rm -f "$(ICON_DIR)/street-racers.svg"
	rm -rf "$(APP_DIR)"
