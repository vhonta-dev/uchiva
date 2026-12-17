# Spec Delta

## ADDED Requirements

### Requirement: Manage friendships on iPhone

The iPhone app SHALL let registered players send friend requests, accept requests addressed to them, and see their saved relationships in the player directory. Competition setup SHALL use accepted friends as roster suggestions where applicable.

#### Scenario: An invitation to connect crosses clients

- **WHEN** a player sends a friend request on iPhone and the recipient accepts it on another client
- **THEN** the iPhone shows the accepted relationship on refresh and can suggest that player when creating a competition

#### Scenario: A request remains pending

- **WHEN** a relationship is still pending
- **THEN** the iPhone shows its pending state and excludes it from accepted-friend roster suggestions
