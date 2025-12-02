# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.0.1] - 2025-01-02

### 🚀 Initial Release

First experimental release of the Unified Security Dashboard supporting both GitHub and GitLab platforms.

### Added

#### GitHub Dashboard (`github.html`)
- **Authentication**: Personal Access Token authentication with scope validation
- **Overview**: Security summary with severity breakdown (Critical/High/Medium/Low)
- **Dependabot Alerts**: View, filter, and manage dependency vulnerabilities
- **Code Scanning**: CodeQL and third-party SAST results with severity filtering
- **Secret Scanning**: Detected secrets with state management
- **Grouped Issues**: Security issues grouped by vulnerability title for bulk actions
- **Issues & Pull Requests**: Repository issues and PRs with label/assignee info
- **Pareto Analysis**: 80/20 analysis identifying top vulnerability sources
- **Bulk Actions**: Assign and dismiss alerts in bulk
- **Export**: CSV and JSON export functionality
- **Rate Limit Handling**: Visual rate limit indicator with automatic throttling
- **GitHub Enterprise Support**: Configurable host URL for self-hosted instances

#### GitLab Dashboard (`gitlab.html`)
- **Authentication**: Personal Access Token authentication with permission checking
- **Overview**: Security summary with project/pipeline/MR statistics
- **Vulnerabilities**: All security vulnerabilities (requires GitLab Ultimate)
- **Dependency Scanning**: Vulnerable packages with manager distribution charts
- **SAST**: Static Application Security Testing findings with language breakdown
- **Secret Detection**: Exposed credentials with type categorization
- **Issues & Merge Requests**: GitLab issues and MRs with state filtering
- **Pipelines**: CI/CD pipelines with security job status indicators
- **Pareto Analysis**: 80/20 analysis for vulnerabilities by project/dependency/type
- **Export**: CSV and JSON export functionality
- **Rate Limit Handling**: Request throttling and limit monitoring
- **Self-Hosted Support**: Configurable instance URL

#### Common Features
- **Landing Page** (`index.html`): Platform selector with links to both dashboards
- **Dark Theme**: Modern dark UI with platform-specific accent colors
- **Responsive Design**: Works on desktop and tablet devices
- **Chart Visualizations**: Doughnut, bar, and Pareto charts using Chart.js
- **Privacy-First**: All processing client-side, tokens never stored
- **Platform Switching**: Easy navigation between GitHub and GitLab dashboards

### Security
- Tokens kept in memory only (never stored in localStorage/sessionStorage)
- Token input cleared after authentication
- Logout clears all sensitive data from memory
- Permission validation before accessing security endpoints

### Known Issues
- GitLab vulnerability APIs require Ultimate license
- Large organizations may hit rate limits during initial scan
- Some GitHub security features require Advanced Security license

---

## Version History

| Version | Date | Platforms | Status |
|---------|------|-----------|--------|
| 0.0.1 | 2025-01-02 | GitHub ✅, GitLab ✅ | Current Release |

---

**Note:** This is experimental software. Version numbers below 1.0.0 may include breaking changes.

