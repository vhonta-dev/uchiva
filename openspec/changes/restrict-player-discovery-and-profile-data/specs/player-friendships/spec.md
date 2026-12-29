# Spec Delta

## MODIFIED Requirements

### Requirement: Send a friend request to a registered player

A registered player SHALL be able to request friendship with an eligible registered player found by display name on web, Android phone, or iPhone. The system SHALL store at most one relationship for a pair. A request SHALL remain pending until its recipient accepts it.

#### Scenario: Send a request

- **WHEN** a registered player sends a request to a player found by name
- **THEN** the sender can see it as outgoing and its recipient can see it as incoming

#### Scenario: Crossed or repeated requests

- **WHEN** both players send requests to each other or the same sender retries
- **THEN** there is a single relationship and the original recipient still has to accept it

#### Scenario: Target is ineligible

- **WHEN** a caller targets their own account, an unknown player, or an account that is no longer approved and active
- **THEN** the system rejects the request without creating a relationship

### Requirement: Accept and view a friendship

Only the recipient of a pending request SHALL be able to accept it. Web, Android phone, and iPhone SHALL let players see their own active relationships and pending requests by counterparty name with no search required. The API SHALL expose relationship state only to its members.

#### Scenario: Recipient accepts

- **WHEN** the recipient accepts or retries acceptance
- **THEN** both parties see Friends and the same accepted relationship persists

#### Scenario: Sender attempts acceptance

- **WHEN** the sender attempts to accept their own request
- **THEN** the system rejects the operation and preserves the existing state

#### Scenario: A third player checks their relationships

- **WHEN** an unrelated registered player opens the player screen or lists their own relationships
- **THEN** the other pair's relationship is absent

#### Scenario: A player opens their relationships before searching

- **WHEN** a player with eligible counterparties opens the player screen with an empty query
- **THEN** the screen shows accepted friends and incoming and outgoing requests with names and applicable actions
- **AND** the app needs no universal player list to render or act on those relationships

### Requirement: Manage friendships on iPhone

The iPhone app SHALL let registered players find eligible accounts by name, send friend requests, accept requests addressed to them, and see their saved relationships. Competition setup SHALL use accepted friends as roster suggestions where applicable.

#### Scenario: An invitation to connect crosses clients

- **WHEN** a player sends a friend request on iPhone and the recipient accepts it on another client
- **THEN** the iPhone shows the accepted relationship on refresh and can suggest that player when creating a competition

#### Scenario: A request remains pending

- **WHEN** a relationship is still pending
- **THEN** the iPhone shows its pending state and excludes it from accepted-friend roster suggestions
