.PHONY: help install dev check test build start d1-migrate-local d1-migrate-remote deploy-worker release-tag android-build android-release android-release-desktop android-mobile-lint android-wear-lint emulator-setup emulator-start emulator-install

android_sdk = $(or $(ANDROID_HOME),$(ANDROID_SDK_ROOT),$(firstword $(wildcard $(HOME)/Library/Android/sdk /opt/homebrew/share/android-commandlinetools $(HOME)/Android/Sdk)))
android_gradle = cd apps/android && JAVA_HOME="$$(./jdk-home)" && export JAVA_HOME && ./gradlew
android_release_timestamp := $(shell date +%Y-%m-%d-%H-%M-%S)
android_release_dir := apps/android/build/releases/$(android_release_timestamp)
ANDROID_RELEASE_DESKTOP ?= $(HOME)/Desktop

help:
	@printf '%s\n' \
	  'install              Install npm workspace dependencies' \
	  'dev                  Start API and web development servers' \
	  'check                Run formatting, token, type, and test checks' \
	  'test                 Run gateway tests against isolated local D1' \
	  'build                Build backend and web workspaces' \
	  'start                Start the production-style API server' \
	  'd1-migrate-local     Apply pending D1 migrations locally' \
	  'd1-migrate-remote    Apply pending D1 migrations to configured remote DB' \
	  'deploy-worker        Deploy the Worker and container' \
	  'release-tag          Create and push a timestamped version tag' \
	  'android-build        Build phone and Wear OS debug APKs' \
	  'android-release      Build timestamped phone and Wear OS release APKs' \
	  'android-release-desktop  Build release APKs and copy them to Desktop' \
	  'android-mobile-lint  Lint the phone app' \
	  'android-wear-lint    Lint the Wear OS app' \
	  'emulator-setup       Install Android SDK packages and create the AVD' \
	  'emulator-start       Build the phone APK and start the emulator' \
	  'emulator-install     Build, install, and launch the phone app' \
	  '' \
	  'See README.md for connecting a watch and installing a published Wear OS APK.'

install:
	npm ci

dev:
	npm run dev

check:
	npm run check

test:
	npm test

build:
	npm run build

start:
	npm start

d1-migrate-local:
	npx wrangler@4.171.1 d1 migrations apply DB --local

d1-migrate-remote:
	npx wrangler@4.171.1 d1 migrations apply DB --remote

deploy-worker:
	npx wrangler@4.171.1 deploy

release-tag:
	@set -e; \
	  tag="v$$(date +%Y-%m-%d-%H-%M)"; \
	  git tag -a "$$tag" -m "$$tag"; \
	  git push origin "refs/tags/$$tag"

android-build android-release android-mobile-lint android-wear-lint: export ANDROID_HOME := $(android_sdk)

android-build:
	$(android_gradle) :mobile:assembleDebug :wear:assembleDebug

android-release:
	$(android_gradle) :mobile:assembleRelease :wear:assembleRelease
	mkdir -p "$(android_release_dir)"
	@set -e; for apk in apps/android/mobile/build/outputs/apk/release/*.apk apps/android/wear/build/outputs/apk/release/*.apk; do \
	  name=$${apk##*/}; \
	  output="$(android_release_dir)/$${name%.apk}-$(android_release_timestamp).apk"; \
	  cp "$$apk" "$$output"; \
	  printf '%s\n' "$$output"; \
	done

android-release-desktop: android-release
	mkdir -p "$(ANDROID_RELEASE_DESKTOP)"
	cp "$(android_release_dir)"/*.apk "$(ANDROID_RELEASE_DESKTOP)/"

android-mobile-lint:
	$(android_gradle) :mobile:lintDebug

android-wear-lint:
	$(android_gradle) :wear:lintDebug

emulator-setup:
	./apps/android/emulator setup

emulator-start:
	./apps/android/emulator start

emulator-install:
	./apps/android/emulator install
