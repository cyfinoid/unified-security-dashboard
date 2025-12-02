# ⚠️ HIGHLY EXPERIMENTAL CODE

**This is experimental code developed rapidly with AI assistance.** While functional, we make no guarantees about stability, accuracy of vulnerability data, or consistent behavior. Use at your own risk and always verify security findings through official platform interfaces.

**To reiterate: This is experimental code. Security decisions should not be made solely based on this tool's output.**

---

# Unified Security Dashboard

A client-side web application for analyzing security alerts, vulnerabilities, and issues across GitHub and GitLab repositories, organizations, and groups. Built for security professionals to get a unified view of their software security posture in real-time.

The tool aggregates security data including Dependabot alerts, code scanning findings, secret detection, SAST results, and vulnerability reports into a single dashboard with filtering, grouping, and export capabilities. All analysis happens directly in your browser - no data ever leaves your machine.

## 🎯 Key Features

### GitHub Dashboard
- **Dependabot Alerts**: View and manage dependency vulnerabilities
- **Code Scanning**: CodeQL and third-party SAST results
- **Secret Scanning**: Detected secrets and credentials
- **Grouped Issues**: Security issues grouped by vulnerability title for bulk actions
- **Issues & PRs**: Repository issues and pull requests with security labels
- **Pareto Analysis**: 80/20 analysis to identify top vulnerability sources

### GitLab Dashboard
- **Vulnerability Management**: All security vulnerabilities (requires GitLab Ultimate)
- **Dependency Scanning**: Vulnerable dependencies with package breakdowns
- **SAST Findings**: Static Application Security Testing results
- **Secret Detection**: Exposed secrets and credentials
- **Pipeline Security**: CI/CD pipelines with security job status
- **Merge Requests**: MRs with pipeline status indicators

### Common Features
- **Multi-Org/Group Support**: Filter by organization or group
- **Severity Filtering**: Focus on critical, high, medium, or low severity
- **Data Export**: Export to CSV or JSON for reporting
- **Rate Limit Handling**: Automatic rate limit detection and throttling
- **Privacy-First**: All processing happens client-side in your browser

## ⚡ Quick Start

### Requirements

**Personal Access Token (REQUIRED)**

Both dashboards require a platform-specific token to operate:

#### GitHub Token
- Create at: GitHub Settings → Developer settings → Personal access tokens
- Required scopes: `repo`, `read:org`, `security_events`
- Without token: 60 requests/hour (insufficient)
- With token: 5,000 requests/hour

#### GitLab Token
- Create at: GitLab Settings → Access Tokens
- Required scopes: `api` or `read_api`, `read_user`
- Default rate limit: 2,000 requests/minute

### Running Locally

1. Clone this repository
2. Open `index.html` in a modern browser (Chrome, Firefox, Safari, Edge)
3. Select your platform (GitHub or GitLab)
4. Enter your Personal Access Token
5. (Optional) Change the host URL for self-hosted instances
6. Click "Connect" to start the analysis

**No server, no installation, no dependencies required** - just open the HTML file!

## 🔍 What It Detects

### GitHub Security Alerts
- **Dependabot**: Vulnerable dependencies with CVE information
- **Code Scanning**: Security issues from CodeQL and other analyzers
- **Secret Scanning**: Exposed API keys, tokens, passwords

### GitLab Security Findings
- **Vulnerability Reports**: Consolidated security findings (Ultimate required)
- **Dependency Scanning**: Vulnerable packages in dependency manifests
- **SAST**: Static analysis findings with file/line references
- **Secret Detection**: Leaked credentials and sensitive data
- **Container Scanning**: Container image vulnerabilities

## 📊 Dashboard Views

| View | GitHub | GitLab | Description |
|------|--------|--------|-------------|
| Overview | ✅ | ✅ | Summary with severity breakdown and charts |
| Dependabot/Dependencies | ✅ | ✅ | Vulnerable package analysis |
| Code Scanning/SAST | ✅ | ✅ | Static analysis findings |
| Secrets | ✅ | ✅ | Exposed credentials |
| Issues | ✅ | ✅ | Repository issues |
| PRs/Merge Requests | ✅ | ✅ | Pull/Merge request status |
| Pipelines | ❌ | ✅ | CI/CD pipeline security jobs |
| Grouped Issues | ✅ | ❌ | Group alerts by vulnerability title |
| Pareto Analysis | ✅ | ✅ | 80/20 analysis of vulnerability sources |

## 🛡️ Privacy & Security

- ✅ All processing in browser (no backend)
- ✅ No data sent to external servers (except GitHub/GitLab APIs)
- ✅ Tokens kept in memory only - never stored
- ✅ Token cleared on page refresh or logout
- ✅ Generated exports remain local

## 🌐 Browser Support

- Chrome/Edge 90+
- Firefox 88+
- Safari 14+
- Modern mobile browsers

## 📁 Project Structure

```
unified-sec-dashboard/
├── index.html              # Landing page (platform selector)
├── github.html             # GitHub Security Dashboard
├── gitlab.html             # GitLab Security Dashboard
├── css/
│   ├── styles.css          # Main stylesheet
│   └── gitlab-styles.css   # GitLab theme overrides
├── js/
│   ├── app.js              # GitHub dashboard logic
│   ├── github-api.js       # GitHub API integration
│   ├── gitlab-app.js       # GitLab dashboard logic
│   ├── gitlab-api.js       # GitLab API integration
│   └── charts.js           # Chart.js configurations
└── README.md
```

## ⚠️ Known Limitations

### GitHub
- Security features require repository admin access
- Some features require GitHub Advanced Security license
- Rate limits may restrict large organization scans

### GitLab
- Vulnerability APIs require **GitLab Ultimate** license
- Self-hosted instances may have different feature availability
- Pipeline security job detection relies on naming conventions

## 🤖 AI-Assisted Development

This project was developed with the assistance of AI tools, most notably **Cursor IDE** and **Claude**. These tools helped accelerate development and improve velocity. All AI-generated code has been reviewed and validated through human inspection to ensure it aligns with the project's intended functionality.

## 📜 License

GNU General Public License v3 (GPLv3) - see [LICENSE](LICENSE) file for details.

## 💬 Community & Discussion

Join our Discord server for discussions, questions, and collaboration:

**[Join our Discord Server](https://discord.gg/7trkcUFrgR)**

Connect with other security researchers, share your findings, and get help with usage and development.

## ⚠️ Disclaimer

This tool is designed for security auditing and analysis of systems you own or have explicit permission to analyze. Always ensure you have proper authorization before using this tool against any systems or repositories you don't own. The authors are not responsible for any misuse of this software.

**Security decisions should not be made solely based on this tool's output.** Always verify findings through official GitHub/GitLab interfaces.

## 🔬 Cyfinoid Research

**Cutting-Edge Software Supply Chain Security Research**

Pioneering advanced software supply chain security research and developing innovative security tools for the community. This tool is part of our free research toolkit - helping security researchers and organizations understand their software security posture.

### 🌐 Software Supply Chain Focus

Specializing in software supply chain attacks, CI/CD pipeline security, and offensive security research. Our research tools help organizations understand their software supply chain vulnerabilities and develop effective defense strategies.

### 🎓 Learn & Explore

Explore our professional training programs, latest research insights, and free open source tools developed from our cutting-edge cybersecurity research.

**[Upcoming Trainings](https://cyfinoid.com/trainings/#upcoming-trainings)** | **[Read Our Blog](https://cyfinoid.com/blog/)** | **[Open Source by Cyfinoid](https://cyfinoid.com/opensource-by-cyfinoid/)**

Hands-on training in software supply chain security, CI/CD pipeline attacks, and offensive security techniques

© 2025 Cyfinoid Research.

