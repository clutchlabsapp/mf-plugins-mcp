Feature: An assistant adds tasks to initiatives with add_task
  add_task puts a new open task in an initiative, by that initiative's id, so
  the assistant can choose any initiative. A task with no initiative is still
  fine, as it was before.

  Background:
    Given I am logged in as the administrator
    And the plugin is turned on
    And the endpoint "Look things up, add people, tasks and notes, change tasks" is turned on
    And the assistant has an API token for "Administrator"

  Scenario: The assistant adds a task to an initiative
    When I create an initiative:
      | Name   | Clean up the river |
      | Type   | Appeal             |
      | Status | Planned            |
    And the assistant adds the task "Plant native reeds" to the initiative "Clean up the river"
    Then the task "Plant native reeds" shows:
      | Subject    | Plant native reeds   |
      | Status     | Open                 |
      | Initiative | Clean up the river   |

  Scenario: The assistant chooses which initiative a task belongs to
    When I create an initiative:
      | Name   | Clean up the river |
      | Type   | Appeal             |
      | Status | Planned            |
    And I create an initiative:
      | Name   | Plant native reeds |
      | Type   | Appeal             |
      | Status | Planned            |
    And the assistant adds the task "Call the funder" to the initiative "Plant native reeds"
    Then the task "Call the funder" shows:
      | Subject    | Call the funder      |
      | Initiative | Plant native reeds   |
