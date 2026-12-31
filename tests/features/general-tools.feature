Feature: An assistant uses any object the plugin may use
  No object or field is built into the general tools. They work on every object
  the plugin asks for, and any an administrator gives it under Access, with the
  fields and choices MissionFlow has for it now.

  Background:
    Given I am logged in as the administrator
    And the plugin is turned on
    And the endpoint "Look things up, add, change and delete records" is turned on
    And the assistant has an API token for "Administrator"

  Scenario: The assistant sees which objects it may use
    When the assistant calls "list_objects"
    Then the answer includes "\"object\":\"task\""

  Scenario: The assistant sees an object's fields and their choices
    When the assistant calls "describe_object" for the object "task"
    Then the answer includes "{\"value\":\"inProgress\",\"label\":\"In Progress\"}"

  Scenario: The assistant adds and changes a record in any object it may change
    When the assistant adds a "task" record:
      | subject | Call the funder |
    And the assistant changes the task "Call the funder" with update_record:
      | priority | High |
    Then the task "Call the funder" shows:
      | Subject  | Call the funder |
      | Priority | High            |

  Scenario: An object the plugin may not add to gets the objects it may
    When the assistant adds a "group" record:
      | name | River Valley |
    Then the assistant is told "This plugin can't add records in group. Ask the user to choose one of these: Interaction (interaction), Person (person), Task (task)"

  Scenario: A field that can't be set gets the fields that can
    When the assistant adds a "task" record:
      | subject | Call the funder |
      | colour  | red             |
    Then the assistant is told "colour can't be set on task. Ask the user to choose from these fields: Subject (subject), Status (status), Priority (priority), Due Date (dueDate), Person (person), Group (group), Initiative (initiative), Notes (notes)"

  Scenario: delete_record is offered only once an administrator allows deleting
    Then the endpoint "Look things up, add, change and delete records" offers these tools:
      | list_objects    |
      | describe_object |
      | read_record     |
      | list_records    |
      | find_person     |
      | create_record   |
      | update_record   |
      | add_task        |
      | add_person      |
      | add_note        |
      | update_task     |
    When the plugin may delete "Task" records
    And the assistant adds the task "Call the funder"
    And the assistant deletes the task "Call the funder"
    And the assistant reads the task "Call the funder"
    Then the assistant is told "Record not found"
