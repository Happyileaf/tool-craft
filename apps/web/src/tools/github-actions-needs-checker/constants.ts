export const DEFAULT_SAMPLE_INPUT = `name: release-pipeline-demo

on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  prepare:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: echo "prepare"

  docs:
    runs-on: ubuntu-latest
    steps:
      - run: echo "independent documentation job"

  lint:
    needs: prepare
    runs-on: ubuntu-latest
    if: \${{ github.event_name == 'push' }}
    steps:
      - run: echo "lint"

  security:
    needs: prepare
    uses: example-org/workflows/.github/workflows/security.yml@v1

  build:
    needs: lint
    runs-on: ubuntu-latest
    strategy:
      matrix:
        node: [20, 22]
    steps:
      - run: echo "build matrix combinations are not graph nodes"

  test:
    needs: [prepare, lint]
    runs-on: ubuntu-latest
    strategy:
      matrix:
        os: [ubuntu-latest, windows-latest]
    steps:
      - run: echo "test"

  deploy:
    needs: [build, test, security]
    runs-on: ubuntu-latest
    if: \${{ always() && needs.test.result == 'success' }}
    steps:
      - run: echo "deploy"

  notify:
    needs: deploy
    runs-on: ubuntu-latest
    if: \${{ always() && needs.deploy.result == 'failure' }}
    steps:
      - run: echo "notify"
`;
