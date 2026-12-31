Feature: An assistant adds people with add_person
  add_person creates a person with their first and last name, which MissionFlow
  needs, plus any of their other fields. Full Name is worked out from the first
  and last name, so the assistant doesn't send it.

  Background:
    Given I am logged in as the administrator
    And the plugin is turned on
    And the endpoint "Look things up, add people, tasks and notes, change tasks" is turned on
    And the assistant has an API token for "Administrator"

  Scenario: The assistant adds a person with their fields
    When I create a group:
      | Name   | River Valley   |
      | Type   | Coalition      |
    And the assistant adds a person:
      | firstName         | Dana                         |
      | lastName          | Wexford                        |
      | pronouns          | she/her                        |
      | namePronunciation | Dan-uh                         |
      | email             | dana.wexford@missionflow.org   |
      | phone             | 555-0117                       |
      | personType        | volunteer                      |
      | primaryGroup      | River Valley                     |
      | notes             | Rides the bus                    |
    Then the person "Dana Wexford" shows:
      | First Name         | Dana                 |
      | Last Name          | Wexford              |
      | Pronouns           | she/her                    |
      | Name Pronunciation | Dan-uh                       |
      | Email              | dana.wexford@missionflow.org |
      | Phone              | 555-0117                       |
      | Type               | Volunteer                      |
      | Primary Group      | River Valley                   |
      | Notes              | Rides the bus                    |

  Scenario: A type MissionFlow doesn't have gets the choices to ask the user about
    When the assistant adds a person:
      | firstName    | Robin |
      | lastName     | Alder |
      | doNotContact | true  |
      | personType   | donor |
    Then the assistant is told "donor is not a valid value for Type. Ask the user to choose one of these. Type: Supporter (supporter), Volunteer (volunteer), Staff (staff), Board Member (board), Program Participant (participant), Other (other)"

  Scenario: A person with no way to be reached is refused
    When the assistant adds a person:
      | firstName | Robin |
      | lastName  | Alder |
    Then the assistant is told "Add an email or phone number, or mark this person Do Not Contact"

  Scenario: The assistant marks a person Do Not Contact
    When the assistant adds a person:
      | firstName    | Robin |
      | lastName     | Alder |
      | doNotContact | true  |
    Then the person "Robin Alder" shows:
      | First Name     | Robin |
      | Last Name      | Alder |
      | Do Not Contact | Yes   |
