# Spec Delta

## ADDED Requirements

### Requirement: Suggest frequent opponents for a new roster

Web, Android phone, and iPhone SHALL offer up to three currently eligible registered opponents from the organizer's own completed games. Rank by completed games played against the organizer, then by the most recent shared game, with a stable final tie-breaker. A frequent-opponent suggestion by itself SHALL require manual selection.

#### Scenario: An organizer has played several opponents

- **WHEN** an organizer opens the roster picker after playing more than three eligible opponents
- **THEN** the three highest-ranked opponents are available as quick picks before entering a search
- **AND** unfinished and abandoned games, games the organizer only scored, guests, and inactive accounts are excluded

#### Scenario: A friend is also a frequent opponent

- **WHEN** an accepted friend ranks among the top three
- **THEN** the picker gives that account one consistent selection state and the existing accepted-friend default applies

#### Scenario: A newer account has little history

- **WHEN** fewer than three eligible opponents are available
- **THEN** the picker shows only the available suggestions and still supports manual name search

#### Scenario: Suggestions are unavailable

- **WHEN** frequent-opponent suggestions fail to load
- **THEN** roster setup can still use name search and available friends

#### Scenario: An organizer has no analytics entitlement

- **WHEN** an approved organizer with eligible game history opens roster selection without a head-to-head analytics entitlement
- **THEN** the organizer can still use their frequent-opponent suggestions

## MODIFIED Requirements

### Requirement: Suggest accepted friends for a new roster

Web, Android phone, and iPhone creation forms SHALL offer eligible accepted friends as roster suggestions and preserve their existing checked defaults where applicable. A roster search field SHALL find other approved registered players by display name. The form SHALL let the organizer deselect suggestions and preserve selected players and roles across searches. The submitted roster SHALL contain the organizer and the selected players, operators, and guests.

#### Scenario: An organizer has accepted and pending relationships

- **WHEN** an organizer opens the creation form with an eligible accepted friend and a pending request
- **THEN** only the accepted friend qualifies for the accepted-friend default and the pending player remains eligible for manual name search

#### Scenario: Organizer removes a suggested friend

- **WHEN** the organizer unchecks a suggested friend and creates the competition with an otherwise valid roster
- **THEN** the submitted roster omits that friend

#### Scenario: Relationship data is unavailable

- **WHEN** the organizer opens a form that cannot retrieve relationships
- **THEN** the roster search field remains usable to create a competition manually

#### Scenario: Organizer searches for several players

- **WHEN** the organizer selects a registered player from search results and then changes or clears the query
- **THEN** the original selection and its role are retained and the organizer can choose additional players or guests
- **AND** clearing the query returns to the scoped suggestions without listing all registered players
