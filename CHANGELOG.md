# Change Log

## 6.0.2

- Use the ISO date style on every connection, so that a database or role whose default DateStyle is not ISO no longer fails the second run with 'Migration 1 from namespace: default was skipped'. Only output changes - migration scripts still read dates in the field order of the session

## 6.0.1

- Close the clients which did connect when a later one fails, so that the process can exit (#32)
- Attempt to close every client on disconnect, even if closing one of them fails
- Stage npm releases using trusted publishing

## 6.0.0

- Require Node.js 22 or later
- Remove lodash dependency
- Remove unreachable support for the deprecated 'audit' migration option (use the 'audit' directive)
- Update async and debug
- Replace eslint and prettier with biome
- Replace husky and lint-staged with lefthook
- Stop reporting coverage to Code Climate
- Run tests against postgres 16 on port 5435
- Update marv, marv-compliance-tests, zUnit, nyc and pg dev dependencies

## 5.0.0

- Use postgres alpine
- Use prettier
- Update dependencies
- Replace Hath with zUnit
- Export an arrow function rather than a regular one

## 4.0.0

- Updated dependencies
- Switch pg to a peer dependency
- Drop support for Node 6

## 3.0.0

- No longer parses directives from script (responsibility moved to marv)
- Removed marv dependency
- Updated dependencies

## 2.2.2

- Automated codeclimate reporting

### Fixed

- Badges

## 2.2.1

- General modernisation
