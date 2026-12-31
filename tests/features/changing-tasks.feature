Feature: An assistant changes tasks with update_task
  The assistant can change a task's subject, status, priority, due date, notes,
  or person. Only the fields it gives change, and staff see who changed what.

  Background:
    Given I am logged in as the administrator
    And the plugin is turned on
    And the endpoint "Look things up, add people, tasks and notes, change tasks" is turned on
    And the assistant has an API token for "Administrator"

  Scenario: The assistant moves a task to In Progress
    When the assistant adds the task "Call the funder"
    And the assistant changes the task "Call the funder":
      | status | inProgress |
    Then the task "Call the funder" shows:
      | Subject | Call the funder |
      | Status  | In Progress     |
    And the task "Call the funder"'s history says "Status" went from "Open" to "In Progress" by "Administrator"

  Scenario: Only the fields given change
    When the assistant adds a task:
      | subject | Send the report      |
      | notes   | Ask about the budget |
    And the assistant changes the task "Send the report":
      | priority | high |
    Then the task "Send the report" shows:
      | Status   | Open                 |
      | Priority | High                 |
      | Notes    | Ask about the budget |

  Scenario: A status given by its label is saved
    When the assistant adds the task "Call the funder"
    And the assistant changes the task "Call the funder":
      | status | In Progress |
    Then the task "Call the funder" shows:
      | Status | In Progress |

  Scenario: A status MissionFlow doesn't have gets the choices to ask the user about
    When the assistant adds the task "Call the funder"
    And the assistant changes the task "Call the funder":
      | status | started |
    Then the assistant is told "started is not a valid value for Status. Ask the user to choose one of these. Status: Open (open), In Progress (inProgress), Waiting (waiting), Done (done), Cancelled (cancelled)"
    And the task "Call the funder" shows:
      | Status | Open |

  Scenario: A priority MissionFlow doesn't have gets the choices to ask the user about
    When the assistant adds the task "Call the funder"
    And the assistant changes the task "Call the funder":
      | priority | urgent |
    Then the assistant is told "urgent is not a valid value for Priority. Ask the user to choose one of these. Priority: Low (low), Normal (normal), High (high)"

  Scenario: Nothing to change is refused
    When the assistant adds the task "Call the funder"
    And the assistant changes nothing on the task "Call the funder"
    Then the assistant is told "Give at least one field to change"

  Scenario: A task that isn't there is refused
    When the assistant calls "update_task" with:
      | id     | 00000000-0000-0000-0000-000000000000 |
      | status | done                                 |
    Then the assistant is told "Record not found"

  Scenario: Only the endpoint that can change records offers update_task
    Given the endpoint "Look things up" is turned on
    Then the endpoint "Look things up" offers these tools:
      | find_person  |
      | read_record  |
      | list_records |
    And the endpoint "Look things up, add people, tasks and notes, change tasks" offers these tools:
      | find_person  |
      | read_record  |
      | list_records |
      | add_task     |
      | add_person   |
      | update_task  |
      | add_note     |
