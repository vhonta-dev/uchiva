# product-identity Delta Specification

## ADDED Requirements

### Requirement: Provide cohesive standalone diagonal-axis sport SVG icons

Uchiva SHALL maintain standalone `42°` diagonal-axis sport SVGs with `1.9px` rounded `currentColor` strokes and a `#ff5269` rose accent dot (Option D: `sport-table-tennis.svg`, `sport-badminton.svg`, plus future-ready `sport-tennis.svg` and `sport-padel.svg`). Selected sport picker tiles SHALL seat the icon in Uchiva navy (`#15243e`) with white strokes for Light and Dark contrast. Only implemented sports SHALL appear in app UI.

#### Scenario: Inspect sport icons across Light and Dark modes

- **WHEN** a player views the competition creation sport picker, competition badges, or Stats sport tabs on web, Android phone, or iPhone in either Light or Dark Mode
- **THEN** Table Tennis and Badminton render their dedicated `42°` diagonal-axis SVGs with legible foreground stroke contrast and Uchiva's rose accent dot

## MODIFIED Requirements

### Requirement: Describe the supported sport on the public showcase

The public showcase at `https://uchiva.vhonta.dev/about` SHALL describe Uchiva as an open-source scoring and competition platform supporting **Table Tennis and Badminton** using "Play. Score. Achieve." and "Play the game. We'll keep score.", preserving all showcase sections. Its hero SHALL provide an interactive **Table Tennis | Badminton** switcher updating all four framed device plates and sport callouts with fictional-player screenshots.

#### Scenario: Browse the showcase without signing in

- **WHEN** a signed-out visitor opens the showcase on a desktop or phone
- **THEN** the page and screenshots load, affected screenshots show the changed apps with fictional players, and the play link opens Uchiva on the production origin
- **AND** page and social metadata identify Uchiva and use the new canonical origin

#### Scenario: Switch sports on the public showcase

- **WHEN** a visitor opens `https://uchiva.vhonta.dev/about` on desktop or phone and clicks **Badminton** (or **Table Tennis**) in the hero sport switcher
- **THEN** the framed Hero Apple plate, Live Scoreboard Web+Wear plate, Match Flow cards, and Stats & History plate update to display that sport's screenshots and rule callouts without removing any page section or internal testing instructions
