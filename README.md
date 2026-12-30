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
