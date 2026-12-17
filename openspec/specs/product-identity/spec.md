# product-identity Specification

## Purpose

Give players one recognizable identity across the website, installed apps, and notifications, with a clear description of the sports they can play.

## Requirements

### Requirement: Present the Uchiva identity across platforms

The web app, Android phone app, and Wear OS app SHALL identify the product as Uchiva in product titles, labels, and copy. They SHALL preserve the original paddle artwork and apply the Uchiva Design System with its existing visual values.

#### Scenario: Open the dashboard and native apps

- **WHEN** a player opens the web dashboard or launches the phone or watch app
- **THEN** the product-facing names and accessibility labels use Uchiva wherever they identify the product
- **AND** the app retains its existing paddle branding, palette, typography, and layout

### Requirement: Describe the supported sport on the public showcase

The public showcase SHALL be available at `https://uchiva.vhonta.dev/about` and describe Uchiva as an open-source sports scoring, match tracking, and competition management platform currently supporting table tennis. It SHALL use the tagline “Play. Score. Achieve.” and the slogan “Play the game. We'll keep score.”

#### Scenario: Browse the showcase without signing in

- **WHEN** a signed-out visitor opens the showcase on a desktop or phone
- **THEN** the page and screenshots load, affected screenshots show the changed apps with fictional players, and the play link opens Uchiva on the production origin
- **AND** page and social metadata identify Uchiva and use the new canonical origin

### Requirement: Brand web installation and notifications

The installable web app and product-branded notifications SHALL use the Uchiva name and original paddle artwork wherever the app icon is displayed.

#### Scenario: Install Uchiva from the new origin

- **WHEN** a supported browser offers to install the app from `https://uchiva.vhonta.dev`
- **THEN** its install details present the Uchiva name and existing paddle icon and open the new origin

#### Scenario: Receive a product-branded notification

- **WHEN** an enrolled browser or the Wear OS app displays a notification with a product label
- **THEN** the label identifies Uchiva
- **AND** the notification still opens or acts on its intended content

#### Scenario: Set up web push after moving origins

- **WHEN** a player with a subscription on the old origin signs in on the Uchiva origin
- **THEN** the app permits push setup on the Uchiva origin through its normal permission and subscription flow
- **AND** a test alert sent to the new subscription opens Uchiva on the new origin
