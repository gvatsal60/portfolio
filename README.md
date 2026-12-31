# Portfolio

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://img.shields.io/github/license/gvatsal60/portfolio)
[![pre-commit.ci status](https://results.pre-commit.ci/badge/github/gvatsal60/portfolio/master.svg)](https://results.pre-commit.ci/latest/github/gvatsal60/portfolio/HEAD)
[![CodeFactor](https://www.codefactor.io/repository/github/gvatsal60/portfolio/badge)](https://www.codefactor.io/repository/github/gvatsal60/portfolio)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=gvatsal60_portfolio2&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=gvatsal60_portfolio2)
![GitHub repo size](https://img.shields.io/github/repo-size/gvatsal60/portfolio)
![GitHub pull-requests](https://img.shields.io/github/issues-pr/gvatsal60/portfolio)
![GitHub Issues](https://img.shields.io/github/issues/gvatsal60/portfolio)
![GitHub forks](https://img.shields.io/github/forks/gvatsal60/portfolio)
![GitHub stars](https://img.shields.io/github/stars/gvatsal60/portfolio)

## About

This is a personal portfolio website showcasing skills, projects, and professional experience.
The project is built using **HTML**, **CSS**, and **JavaScript**, and is deployed on **GitHub Pages**.
It includes sections for About, Resume, and Contact, along with dynamic features like form handling
and responsive design.

## Features

- **Responsive Design**: Optimized for various screen sizes and devices.
- **Dynamic Contact Form**: Integrated with Formspree for handling form submissions.
- **Customizable**: Easily update content and styles to match your personal branding.
- **Pre-commit Hooks**: Ensures code quality with automated checks.
- **GitHub Actions**: Automates deployment and CI/CD workflows.

## Run locally

```sh
make serve             # Python server on 127.0.0.1, prints the URL (random free port)
PORT=8000 make serve   # fixed port
HOST=0.0.0.0 make serve  # reachable from your network (also prints the network URL for a phone)
make docker-serve      # python:3.12-alpine container, published on 127.0.0.1 only
make docker-clean      # remove the preview container
make jekyll-serve      # build with Jekyll instead (needs Ruby and bundler)
make help              # list all targets
```

[`serve.py`](serve.py) serves `src/` the way GitHub Pages does: it strips the Jekyll
front matter and fills in the `default:` value of Liquid tags such as
`{{ site.resume_url | default: '#' }}`. The real resume and contact URLs are only
injected during the GitHub Actions build, so locally those links point to `#`.

## Tests

```sh
make test              # installs the test tools on first run, then runs everything
make test-python       # only the Python tests (serve.py and the Makefile)
make docker-test       # everything inside Docker (no Node.js or browser needed)
npm run test:report    # opens the HTML report of the last run
```

`make test` runs `make test-setup` first. That installs the npm packages and Chromium
(plus Chromium's system libraries on Debian/Ubuntu, which may ask for sudo) only when
something is missing or `package.json`/`package-lock.json` changed. To use a Chromium
you already have, set `PW_CHROMIUM_PATH=/path/to/chrome`. CI runs the same `make test`,
and also `make docker-test`, on every pull request.

The Playwright specs start [`serve.py`](serve.py) on a free port and run each test
twice: once with a desktop layout and once on a Pixel 7 phone. The one exception is
the open-sidebar audit, which is skipped on desktop because that layout has no
sidebar toggle. Third-party hosts
(Google Fonts, the ionicons CDN) are blocked, so the tests never need the network.
Contact form submissions are intercepted and never sent. Any page error or
`console.error` fails a test.

| Spec | What it checks |
| --- | --- |
| `load` | Title and meta tags, standards mode, no Liquid tags left, every asset and image loads, favicons, ICO cache busting, subresource integrity, no console errors |
| `navigation` | About is the start page, each tab shows only its page, any click order, scroll to top, keyboard, tabs stay on screen |
| `about` | Profile, introduction, the four service cards in order with their icons, DevOps card, icon sizes |
| `resume` | Download Resume link opens safely in a new tab and is never disabled by the contact form (#166) |
| `contact` | Labels, ids and attributes of every field, the Send button for every incomplete or invalid case, the posted data, success, HTTP errors, network failure, sending again |
| `sidebar` | "Show Contacts" at seven widths: name, `aria-expanded`, `aria-controls`, mouse and keyboard (#168); social link names (#167) |
| `accessibility` | axe-core (WCAG 2 A/AA and best practices) on every page state, card text contrast that axe cannot measure, keyboard reachability |
| `responsive` | No sideways overflow and everything on screen from 320px phones to 1920px desktops, plus landscape |
| `resilience` | No JavaScript, no icon library, no web fonts, reduced motion switches off the fade and transitions (#172) |
| `dev-server` | `make serve` starts on a free port, renders like GitHub Pages and rejects other host names; runs the Python tests |

The Python tests are [`tests/serve_test.py`](tests/serve_test.py) (rendering, path
safety including symlinks and encoded `..`, the Host check, cancelled requests (#169),
start-up output) and [`tests/makefile_test.py`](tests/makefile_test.py) (`make help`,
`serve`, `clean`, and the Docker targets against a stub `docker` command).

Tests for known bugs can be marked with `knownBug(<issue>)` from
`tests/support/fixtures.js`. They are expected to fail and link to their GitHub issue.
When the bug is fixed, Playwright reports the test as unexpectedly passing, so the
marker can be removed.

## Contributing

Contributions are welcome! Please read our
[Contribution Guidelines](https://github.com/gvatsal60/portfolio/blob/HEAD/CONTRIBUTING.md)
before submitting pull requests.

## License

This project is licensed under the Apache License 2.0 License -
see the [LICENSE](https://github.com/gvatsal60/portfolio/blob/HEAD/LICENSE)
file for details.

## Acknowledgments

- Design and layout inspired by [@codewithsadee](https://github.com/codewithsadee/vcard-personal-portfolio).
- Icons provided by [Ionicons](https://ionicons.com/).
