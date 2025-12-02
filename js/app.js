/**
 * CYFINOID - Main Application
 * Unified GitHub Security Dashboard
 */

// Application State
const AppState = {
    api: null,
    data: null,
    charts: {},
    selectedOrg: 'all',
    actionLog: [],
    groupedAlerts: [],
    permissions: null,
    host: null
};

// DOM Elements Cache
const DOM = {};

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
    cacheDOM();
    setupEventListeners();
    setupPermissionModalHandlers();
    checkStoredToken(); // Also cleans up any previously stored tokens
});

/**
 * Cache DOM elements for performance
 */
function cacheDOM() {
    DOM.authScreen = document.getElementById('auth-screen');
    DOM.dashboard = document.getElementById('dashboard');
    DOM.loadingOverlay = document.getElementById('loading-overlay');
    DOM.loadingText = document.querySelector('.loading-text');
    DOM.authForm = document.getElementById('auth-form');
    DOM.tokenInput = document.getElementById('github-token');
    DOM.hostInput = document.getElementById('github-host');
    DOM.pageTitle = document.getElementById('page-title');
    DOM.orgFilter = document.getElementById('org-filter');
    DOM.userAvatar = document.getElementById('user-avatar');
    DOM.userName = document.getElementById('user-name');
    DOM.lastUpdated = document.getElementById('last-updated-time');
    DOM.toastContainer = document.getElementById('toast-container');
    DOM.navItems = document.querySelectorAll('.nav-item');
    DOM.viewSections = document.querySelectorAll('.view-section');
    
    // Rate limit elements
    DOM.rateLimitIndicator = document.getElementById('rate-limit-indicator');
    DOM.rateLimitRemaining = document.getElementById('rate-limit-remaining');
    DOM.rateLimitTotal = document.getElementById('rate-limit-total');
    DOM.rateLimitFill = document.getElementById('rate-limit-fill');
}

/**
 * Setup event listeners
 */
function setupEventListeners() {
    // Auth form submission
    DOM.authForm.addEventListener('submit', handleAuth);

    // Navigation
    DOM.navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const view = item.dataset.view;
            switchView(view);
        });
    });

    // Organization filter
    DOM.orgFilter.addEventListener('change', (e) => {
        AppState.selectedOrg = e.target.value;
        updateAllViews();
    });

    // Refresh button
    document.getElementById('refresh-data').addEventListener('click', refreshData);

    // Logout button
    document.getElementById('logout-btn').addEventListener('click', logout);

    // Filter change handlers for all filter selects
    document.querySelectorAll('.filter-select').forEach(select => {
        select.addEventListener('change', () => {
            updateCurrentView();
        });
    });
    
    // Specific handlers for grouped view filters
    const groupedTypeFilter = document.getElementById('grouped-type-filter');
    const groupedSeverityFilter = document.getElementById('grouped-severity-filter');
    if (groupedTypeFilter) {
        groupedTypeFilter.addEventListener('change', updateGroupedView);
    }
    if (groupedSeverityFilter) {
        groupedSeverityFilter.addEventListener('change', updateGroupedView);
    }
    
    // Issue and PR state filters
    const issuesStateFilter = document.getElementById('issues-state-filter');
    const prsStateFilter = document.getElementById('prs-state-filter');
    if (issuesStateFilter) {
        issuesStateFilter.addEventListener('change', updateIssuesView);
    }
    if (prsStateFilter) {
        prsStateFilter.addEventListener('change', updatePullRequestsView);
    }

    // Select all checkboxes
    setupSelectAllHandlers();
}

/**
 * Setup select all checkbox handlers
 */
function setupSelectAllHandlers() {
    const selectAllIds = ['select-all-dependabot', 'select-all-code', 'select-all-secrets'];
    selectAllIds.forEach(id => {
        const checkbox = document.getElementById(id);
        if (checkbox) {
            checkbox.addEventListener('change', (e) => {
                const tableBody = e.target.closest('table').querySelector('tbody');
                tableBody.querySelectorAll('input[type="checkbox"]').forEach(cb => {
                    cb.checked = e.target.checked;
                });
            });
        }
    });
}

/**
 * Check for stored token - DISABLED for security
 * Tokens are only kept in memory for the current session
 */
function checkStoredToken() {
    // Security: We intentionally do NOT store or retrieve tokens from localStorage
    // Token is only kept in memory (AppState) and cleared on page refresh
    
    // Clear any previously stored tokens (cleanup from older versions)
    localStorage.removeItem('gh_token');
    localStorage.removeItem('gh_host');
    sessionStorage.removeItem('gh_token');
    sessionStorage.removeItem('gh_host');
}

/**
 * Toggle token visibility
 */
function toggleTokenVisibility() {
    const input = DOM.tokenInput;
    input.type = input.type === 'password' ? 'text' : 'password';
}

// Make it globally accessible
window.toggleTokenVisibility = toggleTokenVisibility;

/**
 * Update rate limit UI
 */
function updateRateLimitUI(status) {
    if (!DOM.rateLimitIndicator) return;
    
    // Update numbers
    DOM.rateLimitRemaining.textContent = status.remaining.toLocaleString();
    DOM.rateLimitTotal.textContent = status.limit.toLocaleString();
    
    // Update progress bar
    const percent = status.percentRemaining;
    DOM.rateLimitFill.style.width = `${percent}%`;
    
    // Update status class
    DOM.rateLimitIndicator.classList.remove('warning', 'critical');
    if (status.isCritical) {
        DOM.rateLimitIndicator.classList.add('critical');
    } else if (status.isLow) {
        DOM.rateLimitIndicator.classList.add('warning');
    }
    
    // Update tooltip
    let tooltip = `API Rate Limit: ${status.remaining}/${status.limit} remaining`;
    if (status.minutesUntilReset) {
        tooltip += ` (resets in ${status.minutesUntilReset} min)`;
    }
    DOM.rateLimitIndicator.title = tooltip;
}

/**
 * Handle rate limit warning
 */
function handleRateLimitWarning(status) {
    if (status.isCritical) {
        showToast(
            `⚠️ API rate limit critical: ${status.remaining} requests remaining. Slowing down...`,
            'error'
        );
    } else if (status.isLow) {
        showToast(
            `API rate limit low: ${status.remaining} requests remaining`,
            'warning'
        );
    }
}

/**
 * Handle authentication
 */
async function handleAuth(e) {
    e.preventDefault();
    
    const token = DOM.tokenInput.value.trim();
    const host = DOM.hostInput.value.trim() || 'https://api.github.com';
    
    if (!token) {
        showToast('Please enter your GitHub token', 'error');
        return;
    }

    showLoading('Authenticating...');
    
    try {
        AppState.api = new GitHubAPI(token, host);
        AppState.host = host; // Store host for token creation URL
        
        // Set up rate limit callbacks
        AppState.api.setRateLimitCallback(updateRateLimitUI, handleRateLimitWarning);
        
        // Check token permissions
        showLoading('Checking token permissions...');
        const permissionResults = await AppState.api.checkPermissions();
        
        if (!permissionResults.valid) {
            hideLoading();
            showToast('Invalid token or authentication failed', 'error');
            return;
        }
        
        // Store permission results for later reference
        AppState.permissions = permissionResults;
        
        // If missing required permissions, show the modal
        if (!permissionResults.canProceed) {
            hideLoading();
            showPermissionModal(permissionResults);
            return;
        }
        
        // Show warning if missing optional permissions but can proceed
        if (permissionResults.missingOptional.length > 0) {
            showToast(
                `Note: Some optional permissions missing. Code scanning may be limited.`,
                'warning'
            );
        }
        
        // Token is only kept in memory (AppState.api) - NOT stored in localStorage/sessionStorage
        // Clear the input field for security
        DOM.tokenInput.value = '';
        
        // Show dashboard
        DOM.authScreen.classList.add('hidden');
        DOM.dashboard.classList.remove('hidden');
        
        // Update user info
        DOM.userAvatar.src = permissionResults.user.avatar_url;
        DOM.userName.textContent = permissionResults.user.login;
        
        // Fetch all data
        await fetchSecurityData();
        
    } catch (error) {
        console.error('Authentication error:', error);
        showToast(`Authentication failed: ${error.message}`, 'error');
        hideLoading();
    }
}

/**
 * Fetch all security data
 */
async function fetchSecurityData() {
    showLoading('Initializing...');
    
    try {
        // First, get initial rate limit status
        const initialStatus = AppState.api.getRateLimitStatus();
        updateRateLimitUI(initialStatus);
        
        AppState.data = await AppState.api.fetchAllSecurityData((progress) => {
            updateLoadingText(progress);
            
            // Update rate limit display during fetch
            const currentStatus = AppState.api.getRateLimitStatus();
            updateRateLimitUI(currentStatus);
        });
        
        // Final rate limit update
        const finalStatus = AppState.api.getRateLimitStatus();
        updateRateLimitUI(finalStatus);
        
        // Populate organization filter
        populateOrgFilter();
        
        // Populate assignee dropdown
        populateAssignees();
        
        // Update timestamp
        DOM.lastUpdated.textContent = new Date().toLocaleString();
        
        // Initialize all views
        updateAllViews();
        
        hideLoading();
        
        // Show success with rate limit info
        const usedCalls = initialStatus.remaining - finalStatus.remaining;
        showToast(
            `Security data loaded successfully (${usedCalls} API calls used, ${finalStatus.remaining} remaining)`, 
            'success'
        );
        
    } catch (error) {
        console.error('Error fetching data:', error);
        
        // Handle rate limit errors specially
        if (error instanceof RateLimitError) {
            const resetTime = error.resetTime ? new Date(error.resetTime * 1000).toLocaleTimeString() : 'soon';
            showToast(
                `Rate limit exceeded. Please wait until ${resetTime} to continue.`,
                'error'
            );
        } else {
            showToast(`Error loading data: ${error.message}`, 'error');
        }
        
        hideLoading();
    }
}

/**
 * Refresh data
 */
async function refreshData() {
    await fetchSecurityData();
}

/**
 * Logout - clears all session data from memory
 */
function logout() {
    // Clear all sensitive data from memory
    AppState.api = null;
    AppState.data = null;
    AppState.permissions = null;
    AppState.host = null;
    
    // Clear any stored tokens (should not exist, but cleanup just in case)
    localStorage.removeItem('gh_token');
    localStorage.removeItem('gh_host');
    sessionStorage.clear();
    
    // Reset UI
    DOM.dashboard.classList.add('hidden');
    DOM.authScreen.classList.remove('hidden');
    DOM.tokenInput.value = '';
    DOM.hostInput.value = 'https://api.github.com';
    
    // Destroy all charts
    Object.values(AppState.charts).forEach(chart => {
        if (chart && typeof chart.destroy === 'function') {
            chart.destroy();
        }
    });
    AppState.charts = {};
    
    showToast('Logged out successfully. Token cleared from memory.', 'success');
}

/**
 * Populate organization filter
 */
function populateOrgFilter() {
    const orgs = new Set();
    
    AppState.data.repositories.forEach(repo => {
        orgs.add(repo.owner.login);
    });
    
    DOM.orgFilter.innerHTML = '<option value="all">All Organizations</option>';
    Array.from(orgs).sort().forEach(org => {
        const option = document.createElement('option');
        option.value = org;
        option.textContent = org;
        DOM.orgFilter.appendChild(option);
    });
}

/**
 * Populate assignee dropdown
 */
function populateAssignees() {
    const assignSelect = document.getElementById('assign-to');
    if (!assignSelect) return;
    
    assignSelect.innerHTML = '<option value="">Select assignee...</option>';
    AppState.data.members.forEach(member => {
        const option = document.createElement('option');
        option.value = member.login;
        option.textContent = member.login;
        assignSelect.appendChild(option);
    });
}

/**
 * Switch view
 */
function switchView(viewName) {
    // Update navigation
    DOM.navItems.forEach(item => {
        item.classList.toggle('active', item.dataset.view === viewName);
    });
    
    // Update view sections
    DOM.viewSections.forEach(section => {
        section.classList.toggle('active', section.id === `view-${viewName}`);
    });
    
    // Update page title
    const titles = {
        'overview': 'Security Overview',
        'grouped': 'Grouped Security Issues',
        'dependabot': 'Dependabot Alerts',
        'code-scanning': 'Code Scanning Alerts',
        'secrets': 'Secret Scanning Alerts',
        'issues': 'Repository Issues',
        'pull-requests': 'Pull Requests',
        'pareto': 'Pareto Analysis',
        'actions': 'Bulk Actions'
    };
    DOM.pageTitle.textContent = titles[viewName] || 'Dashboard';
    
    // Update current view
    updateCurrentView();
}

/**
 * Get filtered data based on selected org
 */
function getFilteredData() {
    if (!AppState.data) return null;
    
    const orgFilter = AppState.selectedOrg;
    
    if (orgFilter === 'all') {
        return AppState.data;
    }
    
    return {
        ...AppState.data,
        dependabotAlerts: AppState.data.dependabotAlerts.filter(a => a.owner === orgFilter),
        codeScanningAlerts: AppState.data.codeScanningAlerts.filter(a => a.owner === orgFilter),
        secretScanningAlerts: AppState.data.secretScanningAlerts.filter(a => a.owner === orgFilter)
    };
}

/**
 * Update all views
 */
function updateAllViews() {
    updateOverview();
    updateGroupedView();
    updateDependabotView();
    updateCodeScanningView();
    updateSecretsView();
    updateIssuesView();
    updatePullRequestsView();
    updateParetoView();
    
    // Populate assignee dropdowns in all views
    populateAllAssigneeDropdowns();
}

/**
 * Update current view
 */
function updateCurrentView() {
    const activeView = document.querySelector('.view-section.active');
    if (!activeView) return;
    
    const viewId = activeView.id.replace('view-', '');
    
    switch (viewId) {
        case 'overview':
            updateOverview();
            break;
        case 'grouped':
            updateGroupedView();
            break;
        case 'dependabot':
            updateDependabotView();
            break;
        case 'code-scanning':
            updateCodeScanningView();
            break;
        case 'secrets':
            updateSecretsView();
            break;
        case 'issues':
            updateIssuesView();
            break;
        case 'pull-requests':
            updatePullRequestsView();
            break;
        case 'pareto':
            updateParetoView();
            break;
    }
}

/**
 * Update Overview
 */
function updateOverview() {
    const data = getFilteredData();
    if (!data) return;
    
    // Combine all alerts
    const allAlerts = [
        ...data.dependabotAlerts.map(a => ({ ...a, type: 'dependabot' })),
        ...data.codeScanningAlerts.map(a => ({ ...a, type: 'code-scanning' })),
        ...data.secretScanningAlerts.map(a => ({ ...a, type: 'secret-scanning' }))
    ];
    
    // Filter to open alerts only for stats
    const openAlerts = allAlerts.filter(a => 
        a.state === 'open' || a.state === 'OPEN'
    );
    
    // Count by severity
    const severityCounts = {
        critical: 0,
        high: 0,
        medium: 0,
        low: 0
    };
    
    openAlerts.forEach(alert => {
        const severity = getSeverity(alert).toLowerCase();
        if (severityCounts.hasOwnProperty(severity)) {
            severityCounts[severity]++;
        }
    });
    
    // Update stat cards
    document.getElementById('stat-critical').textContent = severityCounts.critical;
    document.getElementById('stat-high').textContent = severityCounts.high;
    document.getElementById('stat-medium').textContent = severityCounts.medium;
    document.getElementById('stat-low').textContent = severityCounts.low;
    
    // Update charts
    updateOverviewCharts(data, openAlerts);
    
    // Update recent alerts table
    updateRecentAlertsTable(openAlerts);
}

/**
 * Get severity from alert
 */
function getSeverity(alert) {
    if (alert.type === 'dependabot') {
        return alert.security_advisory?.severity || 
               alert.security_vulnerability?.severity || 
               'unknown';
    } else if (alert.type === 'code-scanning') {
        return alert.rule?.security_severity_level || 
               alert.rule?.severity || 
               'unknown';
    } else {
        return 'high'; // Secret scanning alerts are always high priority
    }
}

/**
 * Update overview charts
 */
function updateOverviewCharts(data, openAlerts) {
    // Destroy existing charts
    ['chart-by-type', 'chart-severity', 'chart-by-org'].forEach(id => {
        if (AppState.charts[id]) {
            AppState.charts[id].destroy();
        }
    });
    
    // Alerts by Type
    const typeCounts = {
        'Dependabot': data.dependabotAlerts.filter(a => a.state === 'open' || a.state === 'OPEN').length,
        'Code Scanning': data.codeScanningAlerts.filter(a => a.state === 'open').length,
        'Secret Scanning': data.secretScanningAlerts.filter(a => a.state === 'open').length
    };
    
    const typeCtx = document.getElementById('chart-by-type').getContext('2d');
    AppState.charts['chart-by-type'] = ChartUtils.createDoughnutChart(
        typeCtx,
        Object.keys(typeCounts),
        Object.values(typeCounts)
    );
    
    // Severity Distribution
    const severityCounts = { critical: 0, high: 0, medium: 0, low: 0 };
    openAlerts.forEach(alert => {
        const severity = getSeverity(alert).toLowerCase();
        if (severityCounts.hasOwnProperty(severity)) {
            severityCounts[severity]++;
        }
    });
    
    const severityCtx = document.getElementById('chart-severity').getContext('2d');
    AppState.charts['chart-severity'] = ChartUtils.createSeverityChart(
        severityCtx,
        severityCounts.critical,
        severityCounts.high,
        severityCounts.medium,
        severityCounts.low
    );
    
    // Alerts by Organization
    const orgCounts = {};
    openAlerts.forEach(alert => {
        const org = alert.owner;
        orgCounts[org] = (orgCounts[org] || 0) + 1;
    });
    
    const sortedOrgs = Object.entries(orgCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    const orgCtx = document.getElementById('chart-by-org').getContext('2d');
    AppState.charts['chart-by-org'] = ChartUtils.createHorizontalBarChart(
        orgCtx,
        sortedOrgs.map(([org]) => org),
        sortedOrgs.map(([, count]) => count)
    );
}

/**
 * Update recent alerts table
 */
function updateRecentAlertsTable(openAlerts) {
    // Filter critical and high only
    const criticalHighAlerts = openAlerts.filter(a => {
        const severity = getSeverity(a).toLowerCase();
        return severity === 'critical' || severity === 'high';
    }).sort((a, b) => {
        const dateA = new Date(a.created_at);
        const dateB = new Date(b.created_at);
        return dateB - dateA;
    }).slice(0, 20);
    
    document.getElementById('critical-high-count').textContent = criticalHighAlerts.length;
    
    const tbody = document.getElementById('recent-alerts-body');
    tbody.innerHTML = criticalHighAlerts.map(alert => `
        <tr>
            <td><span class="severity-badge ${getSeverity(alert).toLowerCase()}">${getSeverity(alert)}</span></td>
            <td>${getAlertTypeLabel(alert.type)}</td>
            <td>
                <div class="repo-name">
                    <span class="repo-org">${alert.owner}</span>
                    <span class="repo-repo">${alert.repo}</span>
                </div>
            </td>
            <td class="truncate">${getAlertTitle(alert)}</td>
            <td class="truncate">${getAlertPackageOrRule(alert)}</td>
            <td>${formatDate(alert.created_at)}</td>
            <td>
                <a href="${alert.html_url}" target="_blank" class="action-btn">View</a>
            </td>
        </tr>
    `).join('');
}

/**
 * Get alert type label
 */
function getAlertTypeLabel(type) {
    const labels = {
        'dependabot': 'Dependabot',
        'code-scanning': 'Code Scan',
        'secret-scanning': 'Secret'
    };
    return labels[type] || type;
}

/**
 * Get alert title
 */
function getAlertTitle(alert) {
    if (alert.type === 'dependabot') {
        return alert.security_advisory?.summary || alert.security_vulnerability?.advisory?.summary || 'N/A';
    } else if (alert.type === 'code-scanning') {
        return alert.rule?.description || alert.rule?.name || 'N/A';
    } else {
        return alert.secret_type_display_name || alert.secret_type || 'Secret Detected';
    }
}

/**
 * Get alert package or rule
 */
function getAlertPackageOrRule(alert) {
    if (alert.type === 'dependabot') {
        return alert.dependency?.package?.name || 
               alert.security_vulnerability?.package?.name || 'N/A';
    } else if (alert.type === 'code-scanning') {
        return alert.rule?.id || 'N/A';
    } else {
        return alert.secret_type || 'N/A';
    }
}

/**
 * Format date
 */
function formatDate(dateString) {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
    });
}

/**
 * Update Dependabot View
 */
function updateDependabotView() {
    const data = getFilteredData();
    if (!data) return;
    
    const severityFilter = document.getElementById('dependabot-severity-filter').value;
    const stateFilter = document.getElementById('dependabot-state-filter').value;
    
    let alerts = data.dependabotAlerts;
    
    // Apply filters
    if (stateFilter !== 'all') {
        alerts = alerts.filter(a => a.state.toLowerCase() === stateFilter);
    }
    if (severityFilter !== 'all') {
        alerts = alerts.filter(a => {
            const severity = (a.security_advisory?.severity || 
                            a.security_vulnerability?.severity || '').toLowerCase();
            return severity === severityFilter;
        });
    }
    
    document.getElementById('dependabot-count').textContent = alerts.length;
    
    // Update charts
    updateDependabotCharts(alerts);
    
    // Update table
    const tbody = document.getElementById('dependabot-body');
    tbody.innerHTML = alerts.slice(0, 100).map(alert => {
        const severity = alert.security_advisory?.severity || 
                        alert.security_vulnerability?.severity || 'unknown';
        const packageName = alert.dependency?.package?.name || 
                           alert.security_vulnerability?.package?.name || 'N/A';
        const summary = alert.security_advisory?.summary || 
                       alert.security_vulnerability?.advisory?.summary || 'N/A';
        
        return `
            <tr>
                <td><input type="checkbox" data-alert-number="${alert.number}" data-repo="${alert.repository}"></td>
                <td><span class="severity-badge ${severity.toLowerCase()}">${severity}</span></td>
                <td>
                    <div class="repo-name">
                        <span class="repo-org">${alert.owner}</span>
                        <span class="repo-repo">${alert.repo}</span>
                    </div>
                </td>
                <td>${packageName}</td>
                <td class="truncate" title="${summary}">${summary}</td>
                <td><span class="state-badge ${alert.state.toLowerCase()}">${alert.state}</span></td>
                <td>${formatDate(alert.created_at)}</td>
                <td>
                    <a href="${alert.html_url}" target="_blank" class="action-btn">View</a>
                </td>
            </tr>
        `;
    }).join('');
}

/**
 * Update Dependabot Charts
 */
function updateDependabotCharts(alerts) {
    // Destroy existing charts
    ['chart-packages', 'chart-ecosystems'].forEach(id => {
        if (AppState.charts[id]) {
            AppState.charts[id].destroy();
        }
    });
    
    // Top Vulnerable Packages
    const packageCounts = {};
    alerts.forEach(alert => {
        const pkg = alert.dependency?.package?.name || 
                   alert.security_vulnerability?.package?.name || 'Unknown';
        packageCounts[pkg] = (packageCounts[pkg] || 0) + 1;
    });
    
    const topPackages = Object.entries(packageCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    const packagesCtx = document.getElementById('chart-packages').getContext('2d');
    AppState.charts['chart-packages'] = ChartUtils.createHorizontalBarChart(
        packagesCtx,
        topPackages.map(([pkg]) => pkg),
        topPackages.map(([, count]) => count),
        ChartUtils.COLORS.red
    );
    
    // Ecosystem Distribution
    const ecosystemCounts = {};
    alerts.forEach(alert => {
        const ecosystem = alert.dependency?.package?.ecosystem || 
                         alert.security_vulnerability?.package?.ecosystem || 'Unknown';
        ecosystemCounts[ecosystem] = (ecosystemCounts[ecosystem] || 0) + 1;
    });
    
    const ecosystemsCtx = document.getElementById('chart-ecosystems').getContext('2d');
    AppState.charts['chart-ecosystems'] = ChartUtils.createDoughnutChart(
        ecosystemsCtx,
        Object.keys(ecosystemCounts),
        Object.values(ecosystemCounts)
    );
}

/**
 * Update Code Scanning View
 */
function updateCodeScanningView() {
    const data = getFilteredData();
    if (!data) return;
    
    const severityFilter = document.getElementById('code-severity-filter').value;
    const stateFilter = document.getElementById('code-state-filter').value;
    
    let alerts = data.codeScanningAlerts;
    
    // Apply filters
    if (stateFilter !== 'all') {
        alerts = alerts.filter(a => a.state.toLowerCase() === stateFilter);
    }
    if (severityFilter !== 'all') {
        alerts = alerts.filter(a => {
            const severity = (a.rule?.security_severity_level || 
                            a.rule?.severity || '').toLowerCase();
            return severity === severityFilter;
        });
    }
    
    document.getElementById('code-scanning-count').textContent = alerts.length;
    
    // Update charts
    updateCodeScanningCharts(alerts);
    
    // Update table
    const tbody = document.getElementById('code-scanning-body');
    tbody.innerHTML = alerts.slice(0, 100).map(alert => {
        const severity = alert.rule?.security_severity_level || 
                        alert.rule?.severity || 'unknown';
        const rule = alert.rule?.id || 'N/A';
        const description = alert.rule?.description || 'N/A';
        const tool = alert.tool?.name || 'N/A';
        
        return `
            <tr>
                <td><input type="checkbox" data-alert-number="${alert.number}" data-repo="${alert.repository}"></td>
                <td><span class="severity-badge ${severity.toLowerCase()}">${severity}</span></td>
                <td>
                    <div class="repo-name">
                        <span class="repo-org">${alert.owner}</span>
                        <span class="repo-repo">${alert.repo}</span>
                    </div>
                </td>
                <td>${rule}</td>
                <td class="truncate" title="${description}">${description}</td>
                <td>${tool}</td>
                <td><span class="state-badge ${alert.state.toLowerCase()}">${alert.state}</span></td>
                <td>${formatDate(alert.created_at)}</td>
                <td>
                    <a href="${alert.html_url}" target="_blank" class="action-btn">View</a>
                </td>
            </tr>
        `;
    }).join('');
}

/**
 * Update Code Scanning Charts
 */
function updateCodeScanningCharts(alerts) {
    // Destroy existing charts
    ['chart-code-types', 'chart-code-tools'].forEach(id => {
        if (AppState.charts[id]) {
            AppState.charts[id].destroy();
        }
    });
    
    // Top Vulnerability Types
    const typeCounts = {};
    alerts.forEach(alert => {
        const type = alert.rule?.id || 'Unknown';
        typeCounts[type] = (typeCounts[type] || 0) + 1;
    });
    
    const topTypes = Object.entries(typeCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    const typesCtx = document.getElementById('chart-code-types').getContext('2d');
    AppState.charts['chart-code-types'] = ChartUtils.createHorizontalBarChart(
        typesCtx,
        topTypes.map(([type]) => type),
        topTypes.map(([, count]) => count),
        ChartUtils.COLORS.blue
    );
    
    // Alerts by Tool
    const toolCounts = {};
    alerts.forEach(alert => {
        const tool = alert.tool?.name || 'Unknown';
        toolCounts[tool] = (toolCounts[tool] || 0) + 1;
    });
    
    const toolsCtx = document.getElementById('chart-code-tools').getContext('2d');
    AppState.charts['chart-code-tools'] = ChartUtils.createDoughnutChart(
        toolsCtx,
        Object.keys(toolCounts),
        Object.values(toolCounts)
    );
}

/**
 * Update Secrets View
 */
function updateSecretsView() {
    const data = getFilteredData();
    if (!data) return;
    
    const stateFilter = document.getElementById('secret-state-filter').value;
    
    let alerts = data.secretScanningAlerts;
    
    // Apply filters
    if (stateFilter !== 'all') {
        alerts = alerts.filter(a => a.state.toLowerCase() === stateFilter);
    }
    
    document.getElementById('secrets-count').textContent = alerts.length;
    
    // Update charts
    updateSecretsCharts(alerts);
    
    // Update table
    const tbody = document.getElementById('secrets-body');
    tbody.innerHTML = alerts.slice(0, 100).map(alert => {
        const secretType = alert.secret_type_display_name || alert.secret_type || 'Unknown';
        const secret = alert.secret ? '***' + alert.secret.slice(-4) : '********';
        
        return `
            <tr>
                <td><input type="checkbox" data-alert-number="${alert.number}" data-repo="${alert.repository}"></td>
                <td>${secretType}</td>
                <td>
                    <div class="repo-name">
                        <span class="repo-org">${alert.owner}</span>
                        <span class="repo-repo">${alert.repo}</span>
                    </div>
                </td>
                <td><code>${secret}</code></td>
                <td><span class="state-badge ${alert.state.toLowerCase()}">${alert.state}</span></td>
                <td>${formatDate(alert.created_at)}</td>
                <td>
                    <a href="${alert.html_url}" target="_blank" class="action-btn">View</a>
                </td>
            </tr>
        `;
    }).join('');
}

/**
 * Update Secrets Charts
 */
function updateSecretsCharts(alerts) {
    // Destroy existing charts
    ['chart-secret-types', 'chart-secret-resolution'].forEach(id => {
        if (AppState.charts[id]) {
            AppState.charts[id].destroy();
        }
    });
    
    // Secret Types
    const typeCounts = {};
    alerts.forEach(alert => {
        const type = alert.secret_type_display_name || alert.secret_type || 'Unknown';
        typeCounts[type] = (typeCounts[type] || 0) + 1;
    });
    
    const typesCtx = document.getElementById('chart-secret-types').getContext('2d');
    AppState.charts['chart-secret-types'] = ChartUtils.createDoughnutChart(
        typesCtx,
        Object.keys(typeCounts),
        Object.values(typeCounts)
    );
    
    // Resolution Status
    const stateCounts = {};
    alerts.forEach(alert => {
        const state = alert.state || 'Unknown';
        stateCounts[state] = (stateCounts[state] || 0) + 1;
    });
    
    const resolutionCtx = document.getElementById('chart-secret-resolution').getContext('2d');
    AppState.charts['chart-secret-resolution'] = ChartUtils.createDoughnutChart(
        resolutionCtx,
        Object.keys(stateCounts),
        Object.values(stateCounts)
    );
}

/**
 * Populate all assignee dropdowns
 */
function populateAllAssigneeDropdowns() {
    const dropdownIds = ['grouped-assignee', 'issues-assignee', 'prs-assignee', 'assign-to'];
    const members = AppState.data?.members || [];
    
    dropdownIds.forEach(id => {
        const dropdown = document.getElementById(id);
        if (dropdown) {
            dropdown.innerHTML = '<option value="">Select assignee...</option>';
            members.forEach(member => {
                const option = document.createElement('option');
                option.value = member.login;
                option.textContent = member.login;
                dropdown.appendChild(option);
            });
        }
    });
}

/**
 * Update Grouped Security View
 */
function updateGroupedView() {
    const data = getFilteredData();
    if (!data) return;
    
    const typeFilter = document.getElementById('grouped-type-filter')?.value || 'all';
    const severityFilter = document.getElementById('grouped-severity-filter')?.value || 'all';
    
    // Combine all security alerts
    let allAlerts = [];
    
    if (typeFilter === 'all' || typeFilter === 'dependabot') {
        allAlerts = allAlerts.concat(
            data.dependabotAlerts
                .filter(a => a.state === 'open' || a.state === 'OPEN')
                .map(a => ({ ...a, alertType: 'dependabot' }))
        );
    }
    
    if (typeFilter === 'all' || typeFilter === 'code-scanning') {
        allAlerts = allAlerts.concat(
            data.codeScanningAlerts
                .filter(a => a.state === 'open')
                .map(a => ({ ...a, alertType: 'code-scanning' }))
        );
    }
    
    if (typeFilter === 'all' || typeFilter === 'secret-scanning') {
        allAlerts = allAlerts.concat(
            data.secretScanningAlerts
                .filter(a => a.state === 'open')
                .map(a => ({ ...a, alertType: 'secret-scanning' }))
        );
    }
    
    // Apply severity filter
    if (severityFilter !== 'all') {
        allAlerts = allAlerts.filter(a => {
            const severity = getSeverity(a).toLowerCase();
            return severity === severityFilter;
        });
    }
    
    // Group by title/summary
    const grouped = {};
    allAlerts.forEach(alert => {
        const title = getAlertTitle(alert);
        const key = `${alert.alertType}::${title}`;
        
        if (!grouped[key]) {
            grouped[key] = {
                title,
                alertType: alert.alertType,
                severity: getSeverity(alert),
                alerts: [],
                repositories: new Set()
            };
        }
        
        grouped[key].alerts.push(alert);
        grouped[key].repositories.add(alert.repository);
    });
    
    // Sort by number of affected repos
    const sortedGroups = Object.values(grouped).sort((a, b) => 
        b.repositories.size - a.repositories.size
    );
    
    // Render grouped cards
    const container = document.getElementById('grouped-issues-container');
    
    if (sortedGroups.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 11.08V12a10 10 0 11-5.93-9.14"/>
                    <polyline points="22,4 12,14.01 9,11.01"/>
                </svg>
                <h4>No Open Security Issues</h4>
                <p>All security alerts have been resolved or there are none to display.</p>
            </div>
        `;
        return;
    }
    
    container.innerHTML = sortedGroups.map((group, index) => {
        const repoList = Array.from(group.repositories);
        const severityClass = group.severity.toLowerCase();
        
        return `
            <div class="grouped-issue-card" data-group-index="${index}">
                <div class="grouped-issue-header" onclick="toggleGroupExpand(${index})">
                    <div class="grouped-checkbox" onclick="event.stopPropagation()">
                        <input type="checkbox" 
                               data-group-index="${index}" 
                               data-alert-type="${group.alertType}"
                               data-repos='${JSON.stringify(repoList)}'
                               onchange="updateGroupedSelection()">
                    </div>
                    <div class="grouped-issue-info">
                        <div class="grouped-issue-title">${escapeHtml(group.title)}</div>
                        <div class="grouped-issue-meta">
                            <span class="grouped-meta-item">
                                <span class="severity-badge ${severityClass}">${group.severity}</span>
                            </span>
                            <span class="grouped-meta-item">
                                ${getAlertTypeLabel(group.alertType)}
                            </span>
                        </div>
                    </div>
                    <div class="grouped-issue-stats">
                        <div class="grouped-stat">
                            <span class="grouped-stat-value">${group.repositories.size}</span>
                            <span class="grouped-stat-label">Repos</span>
                        </div>
                        <div class="grouped-stat">
                            <span class="grouped-stat-value">${group.alerts.length}</span>
                            <span class="grouped-stat-label">Alerts</span>
                        </div>
                    </div>
                    <button class="grouped-expand-btn" onclick="event.stopPropagation(); toggleGroupExpand(${index})">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="6,9 12,15 18,9"/>
                        </svg>
                    </button>
                </div>
                <div class="grouped-repos-list">
                    ${repoList.map(repo => {
                        const repoAlerts = group.alerts.filter(a => a.repository === repo);
                        const firstAlert = repoAlerts[0];
                        return `
                            <div class="grouped-repo-item">
                                <div class="grouped-repo-info">
                                    <div class="grouped-repo-checkbox">
                                        <input type="checkbox" 
                                               data-repo="${repo}" 
                                               data-alert-numbers='${JSON.stringify(repoAlerts.map(a => a.number))}'
                                               data-alert-type="${group.alertType}">
                                    </div>
                                    <span class="grouped-repo-name">${repo}</span>
                                    <span class="badge">${repoAlerts.length}</span>
                                </div>
                                <div class="grouped-repo-actions">
                                    <a href="${firstAlert.html_url}" target="_blank" class="action-btn">View</a>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }).join('');
    
    // Store groups in AppState for bulk actions
    AppState.groupedAlerts = sortedGroups;
}

/**
 * Toggle group expand/collapse
 */
function toggleGroupExpand(index) {
    const card = document.querySelector(`[data-group-index="${index}"]`);
    if (card) {
        card.classList.toggle('expanded');
    }
}
window.toggleGroupExpand = toggleGroupExpand;

/**
 * Update grouped selection count
 */
function updateGroupedSelection() {
    const checkboxes = document.querySelectorAll('#grouped-issues-container input[type="checkbox"]:checked');
    let totalRepos = 0;
    
    checkboxes.forEach(cb => {
        const repos = cb.dataset.repos;
        if (repos) {
            totalRepos += JSON.parse(repos).length;
        }
    });
    
    document.getElementById('grouped-selected-count').textContent = checkboxes.length;
    document.getElementById('grouped-repos-count').textContent = totalRepos;
}
window.updateGroupedSelection = updateGroupedSelection;

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/**
 * Update Issues View
 */
function updateIssuesView() {
    const data = getFilteredData();
    if (!data) return;
    
    const stateFilter = document.getElementById('issues-state-filter')?.value || 'open';
    
    let issues = data.issues || [];
    
    // Apply state filter
    if (stateFilter !== 'all') {
        issues = issues.filter(i => i.state === stateFilter);
    }
    
    document.getElementById('issues-count').textContent = issues.length;
    
    const tbody = document.getElementById('issues-body');
    tbody.innerHTML = issues.slice(0, 100).map(issue => {
        const labels = issue.labels || [];
        const assignees = issue.assignees || [];
        
        return `
            <tr>
                <td><input type="checkbox" data-issue-number="${issue.number}" data-repo="${issue.repository}"></td>
                <td><span class="pr-state ${issue.state}">${issue.state}</span></td>
                <td>
                    <div class="repo-name">
                        <span class="repo-org">${issue.owner}</span>
                        <span class="repo-repo">${issue.repo}</span>
                    </div>
                </td>
                <td class="truncate">
                    <a href="${issue.html_url}" target="_blank" class="link">${escapeHtml(issue.title)}</a>
                </td>
                <td>
                    <div class="label-list">
                        ${labels.slice(0, 3).map(l => `
                            <span class="label-tag" style="background: #${l.color}20; color: #${l.color}">${l.name}</span>
                        `).join('')}
                        ${labels.length > 3 ? `<span class="label-tag">+${labels.length - 3}</span>` : ''}
                    </div>
                </td>
                <td>
                    <div class="assignee-list">
                        ${assignees.slice(0, 3).map(a => `
                            <img src="${a.avatar_url}" alt="${a.login}" class="assignee-avatar" title="${a.login}">
                        `).join('')}
                        ${assignees.length > 3 ? `<span class="label-tag">+${assignees.length - 3}</span>` : ''}
                        ${assignees.length === 0 ? '<span style="color: var(--text-secondary); font-size: 12px;">Unassigned</span>' : ''}
                    </div>
                </td>
                <td>${formatDate(issue.created_at)}</td>
                <td>
                    <a href="${issue.html_url}" target="_blank" class="action-btn">View</a>
                </td>
            </tr>
        `;
    }).join('');
    
    // Setup select all
    setupTableSelectAll('select-all-issues', 'issues-body', 'issues-selected-count');
}

/**
 * Update Pull Requests View
 */
function updatePullRequestsView() {
    const data = getFilteredData();
    if (!data) return;
    
    const stateFilter = document.getElementById('prs-state-filter')?.value || 'open';
    
    let prs = data.pullRequests || [];
    
    // Apply state filter
    if (stateFilter !== 'all') {
        prs = prs.filter(pr => pr.state === stateFilter);
    }
    
    document.getElementById('prs-count').textContent = prs.length;
    
    const tbody = document.getElementById('prs-body');
    tbody.innerHTML = prs.slice(0, 100).map(pr => {
        const reviewers = pr.requested_reviewers || [];
        const author = pr.user;
        const isMerged = pr.merged_at !== null;
        const stateClass = isMerged ? 'merged' : pr.state;
        const stateText = isMerged ? 'merged' : pr.state;
        
        return `
            <tr>
                <td><input type="checkbox" data-pr-number="${pr.number}" data-repo="${pr.repository}"></td>
                <td><span class="pr-state ${stateClass}">${stateText}</span></td>
                <td>
                    <div class="repo-name">
                        <span class="repo-org">${pr.owner}</span>
                        <span class="repo-repo">${pr.repo}</span>
                    </div>
                </td>
                <td class="truncate">
                    <a href="${pr.html_url}" target="_blank" class="link">${escapeHtml(pr.title)}</a>
                </td>
                <td>
                    ${author ? `<img src="${author.avatar_url}" alt="${author.login}" class="assignee-avatar" title="${author.login}">` : ''}
                    <span style="margin-left: 8px; font-size: 12px;">${author?.login || 'Unknown'}</span>
                </td>
                <td>
                    <div class="assignee-list">
                        ${reviewers.slice(0, 3).map(r => `
                            <img src="${r.avatar_url}" alt="${r.login}" class="assignee-avatar" title="${r.login}">
                        `).join('')}
                        ${reviewers.length > 3 ? `<span class="label-tag">+${reviewers.length - 3}</span>` : ''}
                        ${reviewers.length === 0 ? '<span style="color: var(--text-secondary); font-size: 12px;">None</span>' : ''}
                    </div>
                </td>
                <td>${formatDate(pr.created_at)}</td>
                <td>
                    <a href="${pr.html_url}" target="_blank" class="action-btn">View</a>
                </td>
            </tr>
        `;
    }).join('');
    
    // Setup select all
    setupTableSelectAll('select-all-prs', 'prs-body', 'prs-selected-count');
}

/**
 * Setup select all checkbox for a table
 */
function setupTableSelectAll(selectAllId, tbodyId, countId) {
    const selectAll = document.getElementById(selectAllId);
    const tbody = document.getElementById(tbodyId);
    const countEl = document.getElementById(countId);
    
    if (!selectAll || !tbody) return;
    
    selectAll.addEventListener('change', (e) => {
        tbody.querySelectorAll('input[type="checkbox"]').forEach(cb => {
            cb.checked = e.target.checked;
        });
        updateSelectionCount(tbodyId, countId);
    });
    
    tbody.addEventListener('change', (e) => {
        if (e.target.type === 'checkbox') {
            updateSelectionCount(tbodyId, countId);
        }
    });
}

/**
 * Update selection count for a table
 */
function updateSelectionCount(tbodyId, countId) {
    const tbody = document.getElementById(tbodyId);
    const countEl = document.getElementById(countId);
    if (!tbody || !countEl) return;
    
    const count = tbody.querySelectorAll('input[type="checkbox"]:checked').length;
    countEl.textContent = count;
}

/**
 * Bulk assign grouped security issues
 */
async function bulkAssignGrouped() {
    const assignee = document.getElementById('grouped-assignee').value;
    if (!assignee) {
        showToast('Please select an assignee', 'warning');
        return;
    }
    
    const selectedGroups = document.querySelectorAll('#grouped-issues-container .grouped-issue-header input[type="checkbox"]:checked');
    if (selectedGroups.length === 0) {
        showToast('Please select at least one group', 'warning');
        return;
    }
    
    // For security alerts, we create tracking issues with assignment
    showLoading('Creating tracking issues and assigning...');
    
    let successCount = 0;
    let errorCount = 0;
    
    for (const checkbox of selectedGroups) {
        const repos = JSON.parse(checkbox.dataset.repos || '[]');
        const groupIndex = checkbox.dataset.groupIndex;
        const group = AppState.groupedAlerts?.[groupIndex];
        
        if (!group) continue;
        
        for (const repoPath of repos) {
            const [owner, repo] = repoPath.split('/');
            
            try {
                // Create a tracking issue for this security alert
                const issueTitle = `[Security] ${group.title}`;
                const issueBody = `## Security Alert\n\n**Type:** ${getAlertTypeLabel(group.alertType)}\n**Severity:** ${group.severity}\n\nThis issue was automatically created to track the security alert.\n\nPlease review and remediate this vulnerability.`;
                
                await AppState.api.createIssue(owner, repo, issueTitle, issueBody, ['security'], [assignee]);
                successCount++;
                
                updateLoadingText(`Creating issues... (${successCount} created)`);
                updateRateLimitUI(AppState.api.getRateLimitStatus());
                
            } catch (error) {
                console.error(`Error creating issue for ${repoPath}:`, error);
                errorCount++;
            }
        }
    }
    
    hideLoading();
    
    if (successCount > 0) {
        showToast(`Created ${successCount} tracking issue(s) assigned to ${assignee}`, 'success');
        addToActionLog(`Created ${successCount} security tracking issues assigned to ${assignee}`);
    }
    if (errorCount > 0) {
        showToast(`Failed to create ${errorCount} issue(s)`, 'error');
    }
}
window.bulkAssignGrouped = bulkAssignGrouped;

/**
 * Bulk dismiss grouped security issues
 */
async function bulkDismissGrouped() {
    const selectedGroups = document.querySelectorAll('#grouped-issues-container .grouped-issue-header input[type="checkbox"]:checked');
    if (selectedGroups.length === 0) {
        showToast('Please select at least one group', 'warning');
        return;
    }
    
    if (!confirm(`Are you sure you want to dismiss all alerts in ${selectedGroups.length} group(s)?`)) {
        return;
    }
    
    showLoading('Dismissing alerts...');
    
    let successCount = 0;
    let errorCount = 0;
    
    for (const checkbox of selectedGroups) {
        const groupIndex = checkbox.dataset.groupIndex;
        const group = AppState.groupedAlerts?.[groupIndex];
        
        if (!group) continue;
        
        for (const alert of group.alerts) {
            try {
                if (group.alertType === 'dependabot') {
                    await AppState.api.dismissDependabotAlert(alert.owner, alert.repo, alert.number, 'not_used');
                } else if (group.alertType === 'code-scanning') {
                    await AppState.api.dismissCodeScanningAlert(alert.owner, alert.repo, alert.number, 'won\'t fix');
                } else if (group.alertType === 'secret-scanning') {
                    await AppState.api.resolveSecretScanningAlert(alert.owner, alert.repo, alert.number, 'wont_fix');
                }
                successCount++;
                
                updateLoadingText(`Dismissing alerts... (${successCount} dismissed)`);
                updateRateLimitUI(AppState.api.getRateLimitStatus());
                
            } catch (error) {
                console.error(`Error dismissing alert:`, error);
                errorCount++;
            }
        }
    }
    
    hideLoading();
    
    if (successCount > 0) {
        showToast(`Dismissed ${successCount} alert(s)`, 'success');
        addToActionLog(`Dismissed ${successCount} security alerts across ${selectedGroups.length} group(s)`);
    }
    if (errorCount > 0) {
        showToast(`Failed to dismiss ${errorCount} alert(s)`, 'error');
    }
    
    // Refresh data
    await fetchSecurityData();
}
window.bulkDismissGrouped = bulkDismissGrouped;

/**
 * Bulk assign issues
 */
async function bulkAssignIssues() {
    const assignee = document.getElementById('issues-assignee').value;
    if (!assignee) {
        showToast('Please select an assignee', 'warning');
        return;
    }
    
    const selectedCheckboxes = document.querySelectorAll('#issues-body input[type="checkbox"]:checked');
    if (selectedCheckboxes.length === 0) {
        showToast('Please select at least one issue', 'warning');
        return;
    }
    
    showLoading('Assigning issues...');
    
    let successCount = 0;
    let errorCount = 0;
    
    for (const checkbox of selectedCheckboxes) {
        const issueNumber = checkbox.dataset.issueNumber;
        const [owner, repo] = checkbox.dataset.repo.split('/');
        
        try {
            await AppState.api.assignIssue(owner, repo, issueNumber, [assignee]);
            successCount++;
            
            updateLoadingText(`Assigning issues... (${successCount}/${selectedCheckboxes.length})`);
            updateRateLimitUI(AppState.api.getRateLimitStatus());
            
        } catch (error) {
            console.error(`Error assigning issue ${issueNumber}:`, error);
            errorCount++;
        }
    }
    
    hideLoading();
    
    if (successCount > 0) {
        showToast(`Assigned ${successCount} issue(s) to ${assignee}`, 'success');
        addToActionLog(`Assigned ${successCount} issues to ${assignee}`);
    }
    if (errorCount > 0) {
        showToast(`Failed to assign ${errorCount} issue(s)`, 'error');
    }
    
    // Refresh data
    await fetchSecurityData();
}
window.bulkAssignIssues = bulkAssignIssues;

/**
 * Bulk assign pull requests
 */
async function bulkAssignPRs() {
    const assignee = document.getElementById('prs-assignee').value;
    if (!assignee) {
        showToast('Please select an assignee', 'warning');
        return;
    }
    
    const selectedCheckboxes = document.querySelectorAll('#prs-body input[type="checkbox"]:checked');
    if (selectedCheckboxes.length === 0) {
        showToast('Please select at least one PR', 'warning');
        return;
    }
    
    showLoading('Assigning PRs...');
    
    let successCount = 0;
    let errorCount = 0;
    
    for (const checkbox of selectedCheckboxes) {
        const prNumber = checkbox.dataset.prNumber;
        const [owner, repo] = checkbox.dataset.repo.split('/');
        
        try {
            await AppState.api.assignPullRequest(owner, repo, prNumber, [assignee]);
            successCount++;
            
            updateLoadingText(`Assigning PRs... (${successCount}/${selectedCheckboxes.length})`);
            updateRateLimitUI(AppState.api.getRateLimitStatus());
            
        } catch (error) {
            console.error(`Error assigning PR ${prNumber}:`, error);
            errorCount++;
        }
    }
    
    hideLoading();
    
    if (successCount > 0) {
        showToast(`Assigned ${successCount} PR(s) to ${assignee}`, 'success');
        addToActionLog(`Assigned ${successCount} pull requests to ${assignee}`);
    }
    if (errorCount > 0) {
        showToast(`Failed to assign ${errorCount} PR(s)`, 'error');
    }
    
    // Refresh data
    await fetchSecurityData();
}
window.bulkAssignPRs = bulkAssignPRs;

/**
 * Update Pareto View
 */
function updateParetoView() {
    const data = getFilteredData();
    if (!data) return;
    
    // All open alerts
    const allAlerts = [
        ...data.dependabotAlerts.filter(a => a.state === 'open' || a.state === 'OPEN'),
        ...data.codeScanningAlerts.filter(a => a.state === 'open'),
        ...data.secretScanningAlerts.filter(a => a.state === 'open')
    ];
    
    // Pareto by Repository
    updateParetoByRepo(allAlerts);
    
    // Pareto by Package (Dependabot only)
    updateParetoByPackage(data.dependabotAlerts.filter(a => a.state === 'open' || a.state === 'OPEN'));
    
    // Pareto by Vulnerability Type
    updateParetoByVulnType(allAlerts);
}

/**
 * Update Pareto by Repository
 */
function updateParetoByRepo(alerts) {
    const repoCounts = {};
    alerts.forEach(alert => {
        repoCounts[alert.repository] = (repoCounts[alert.repository] || 0) + 1;
    });
    
    const sorted = Object.entries(repoCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    // Destroy existing chart
    if (AppState.charts['chart-pareto-repos']) {
        AppState.charts['chart-pareto-repos'].destroy();
    }
    
    const ctx = document.getElementById('chart-pareto-repos').getContext('2d');
    AppState.charts['chart-pareto-repos'] = ChartUtils.createParetoChart(
        ctx,
        sorted.map(([repo]) => repo.split('/')[1] || repo),
        sorted.map(([, count]) => count)
    );
    
    // Calculate insight
    const total = alerts.length;
    const insight = ChartUtils.calculateParetoInsight(sorted.map(([, count]) => count), total);
    document.getElementById('pareto-repos-insight').textContent = insight.message;
    
    // Update list
    const list = document.getElementById('pareto-repos-list');
    let cumulative = 0;
    list.innerHTML = sorted.map(([repo, count]) => {
        cumulative += count;
        const percent = ((cumulative / total) * 100).toFixed(1);
        return `
            <div class="pareto-item">
                <span class="pareto-item-name">${repo}</span>
                <span class="pareto-item-value">${count}</span>
                <span class="pareto-item-percent">${percent}%</span>
            </div>
        `;
    }).join('');
}

/**
 * Update Pareto by Package
 */
function updateParetoByPackage(alerts) {
    const packageCounts = {};
    alerts.forEach(alert => {
        const pkg = alert.dependency?.package?.name || 
                   alert.security_vulnerability?.package?.name || 'Unknown';
        packageCounts[pkg] = (packageCounts[pkg] || 0) + 1;
    });
    
    const sorted = Object.entries(packageCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    // Destroy existing chart
    if (AppState.charts['chart-pareto-packages']) {
        AppState.charts['chart-pareto-packages'].destroy();
    }
    
    const ctx = document.getElementById('chart-pareto-packages').getContext('2d');
    AppState.charts['chart-pareto-packages'] = ChartUtils.createParetoChart(
        ctx,
        sorted.map(([pkg]) => pkg),
        sorted.map(([, count]) => count)
    );
    
    // Calculate insight
    const total = alerts.length;
    const insight = ChartUtils.calculateParetoInsight(sorted.map(([, count]) => count), total);
    document.getElementById('pareto-packages-insight').textContent = 
        total > 0 ? insight.message : 'No Dependabot alerts found';
    
    // Update list
    const list = document.getElementById('pareto-packages-list');
    let cumulative = 0;
    list.innerHTML = sorted.map(([pkg, count]) => {
        cumulative += count;
        const percent = total > 0 ? ((cumulative / total) * 100).toFixed(1) : 0;
        return `
            <div class="pareto-item">
                <span class="pareto-item-name">${pkg}</span>
                <span class="pareto-item-value">${count}</span>
                <span class="pareto-item-percent">${percent}%</span>
            </div>
        `;
    }).join('');
}

/**
 * Update Pareto by Vulnerability Type
 */
function updateParetoByVulnType(alerts) {
    const vulnCounts = {};
    alerts.forEach(alert => {
        let vulnType = 'Unknown';
        if (alert.type === 'dependabot') {
            vulnType = alert.security_advisory?.cwe_ids?.[0] || 
                      alert.security_vulnerability?.advisory?.cwe_ids?.[0] || 
                      'Dependency Vulnerability';
        } else if (alert.type === 'code-scanning') {
            vulnType = alert.rule?.name || alert.rule?.id || 'Code Issue';
        } else {
            vulnType = alert.secret_type_display_name || alert.secret_type || 'Secret Exposure';
        }
        vulnCounts[vulnType] = (vulnCounts[vulnType] || 0) + 1;
    });
    
    const sorted = Object.entries(vulnCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    // Destroy existing chart
    if (AppState.charts['chart-pareto-vulns']) {
        AppState.charts['chart-pareto-vulns'].destroy();
    }
    
    const ctx = document.getElementById('chart-pareto-vulns').getContext('2d');
    AppState.charts['chart-pareto-vulns'] = ChartUtils.createParetoChart(
        ctx,
        sorted.map(([vuln]) => vuln),
        sorted.map(([, count]) => count)
    );
    
    // Calculate insight
    const total = alerts.length;
    const insight = ChartUtils.calculateParetoInsight(sorted.map(([, count]) => count), total);
    document.getElementById('pareto-vulns-insight').textContent = 
        total > 0 ? insight.message : 'No open alerts found';
    
    // Update list
    const list = document.getElementById('pareto-vulns-list');
    let cumulative = 0;
    list.innerHTML = sorted.map(([vuln, count]) => {
        cumulative += count;
        const percent = total > 0 ? ((cumulative / total) * 100).toFixed(1) : 0;
        return `
            <div class="pareto-item">
                <span class="pareto-item-name">${vuln}</span>
                <span class="pareto-item-value">${count}</span>
                <span class="pareto-item-percent">${percent}%</span>
            </div>
        `;
    }).join('');
}

/**
 * Bulk Actions
 */
async function performBulkAssign() {
    const assignee = document.getElementById('assign-to').value;
    if (!assignee) {
        showToast('Please select an assignee', 'warning');
        return;
    }
    
    showToast(`Assignment feature requires GitHub Issues integration`, 'warning');
    addToActionLog(`Attempted to assign alerts to ${assignee}`);
}

async function performBulkDismiss() {
    const dismissType = document.getElementById('dismiss-type').value;
    const dismissReason = document.getElementById('dismiss-reason').value;
    const dismissComment = document.getElementById('dismiss-comment').value;
    
    // Get selected checkboxes
    let tableId;
    if (dismissType === 'dependabot') {
        tableId = 'dependabot-body';
    } else if (dismissType === 'code-scanning') {
        tableId = 'code-scanning-body';
    } else {
        tableId = 'secrets-body';
    }
    
    const selectedCheckboxes = document.querySelectorAll(`#${tableId} input[type="checkbox"]:checked`);
    
    if (selectedCheckboxes.length === 0) {
        showToast('Please select alerts to dismiss', 'warning');
        return;
    }
    
    // Check rate limit before bulk operation
    const rateLimitStatus = AppState.api.getRateLimitStatus();
    if (rateLimitStatus.remaining < selectedCheckboxes.length) {
        showToast(
            `Not enough API calls remaining (${rateLimitStatus.remaining}). Need ${selectedCheckboxes.length} for this operation.`,
            'error'
        );
        return;
    }
    
    showLoading('Dismissing alerts...');
    
    let successCount = 0;
    let errorCount = 0;
    let rateLimited = false;
    
    for (const checkbox of selectedCheckboxes) {
        if (rateLimited) break;
        
        const alertNumber = checkbox.dataset.alertNumber;
        const [owner, repo] = checkbox.dataset.repo.split('/');
        
        try {
            if (dismissType === 'dependabot') {
                await AppState.api.dismissDependabotAlert(owner, repo, alertNumber, dismissReason, dismissComment);
            } else if (dismissType === 'code-scanning') {
                await AppState.api.dismissCodeScanningAlert(owner, repo, alertNumber, dismissReason, dismissComment);
            } else {
                await AppState.api.resolveSecretScanningAlert(owner, repo, alertNumber, 'wont_fix');
            }
            successCount++;
            
            // Update progress
            updateLoadingText(`Dismissing alerts... (${successCount}/${selectedCheckboxes.length})`);
            updateRateLimitUI(AppState.api.getRateLimitStatus());
            
        } catch (error) {
            console.error(`Error dismissing alert ${alertNumber}:`, error);
            
            if (error instanceof RateLimitError) {
                rateLimited = true;
                showToast('Rate limit reached. Stopping bulk operation.', 'error');
            } else {
                errorCount++;
            }
        }
    }
    
    hideLoading();
    
    if (successCount > 0) {
        showToast(`Successfully dismissed ${successCount} alert(s)`, 'success');
        addToActionLog(`Dismissed ${successCount} ${dismissType} alert(s) - Reason: ${dismissReason}`);
    }
    if (errorCount > 0) {
        showToast(`Failed to dismiss ${errorCount} alert(s)`, 'error');
    }
    
    // Refresh data
    await fetchSecurityData();
}

function exportReport() {
    const format = document.getElementById('export-format').value;
    const scope = document.getElementById('export-scope').value;
    
    const data = getFilteredData();
    if (!data) return;
    
    let allAlerts = [
        ...data.dependabotAlerts.map(a => ({ ...a, type: 'dependabot' })),
        ...data.codeScanningAlerts.map(a => ({ ...a, type: 'code-scanning' })),
        ...data.secretScanningAlerts.map(a => ({ ...a, type: 'secret-scanning' }))
    ];
    
    // Apply scope filter
    if (scope === 'open') {
        allAlerts = allAlerts.filter(a => a.state === 'open' || a.state === 'OPEN');
    } else if (scope === 'critical-high') {
        allAlerts = allAlerts.filter(a => {
            const severity = getSeverity(a).toLowerCase();
            return severity === 'critical' || severity === 'high';
        });
    }
    
    // Prepare export data
    const exportData = allAlerts.map(alert => ({
        type: alert.type,
        repository: alert.repository,
        severity: getSeverity(alert),
        state: alert.state,
        title: getAlertTitle(alert),
        package_or_rule: getAlertPackageOrRule(alert),
        created_at: alert.created_at,
        url: alert.html_url
    }));
    
    let content;
    let filename;
    let mimeType;
    
    if (format === 'csv') {
        const headers = Object.keys(exportData[0] || {}).join(',');
        const rows = exportData.map(row => 
            Object.values(row).map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')
        );
        content = [headers, ...rows].join('\n');
        filename = `security-report-${new Date().toISOString().split('T')[0]}.csv`;
        mimeType = 'text/csv';
    } else {
        content = JSON.stringify(exportData, null, 2);
        filename = `security-report-${new Date().toISOString().split('T')[0]}.json`;
        mimeType = 'application/json';
    }
    
    // Download file
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    showToast(`Exported ${exportData.length} alerts to ${filename}`, 'success');
    addToActionLog(`Exported ${exportData.length} alerts as ${format.toUpperCase()}`);
}

// Make bulk action functions globally accessible
window.performBulkAssign = performBulkAssign;
window.performBulkDismiss = performBulkDismiss;
window.exportReport = exportReport;

/**
 * Add entry to action log
 */
function addToActionLog(message) {
    const log = document.getElementById('action-log');
    const emptyMessage = log.querySelector('.log-empty');
    if (emptyMessage) {
        emptyMessage.remove();
    }
    
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    
    const messageSpan = document.createElement('span');
    messageSpan.className = 'log-message';
    messageSpan.textContent = message;
    
    const timeSpan = document.createElement('span');
    timeSpan.className = 'log-time';
    timeSpan.textContent = new Date().toLocaleTimeString();
    
    entry.appendChild(messageSpan);
    entry.appendChild(timeSpan);
    
    log.insertBefore(entry, log.firstChild);
    
    AppState.actionLog.push({
        message,
        time: new Date().toISOString()
    });
}

/**
 * Show permission error modal
 */
function showPermissionModal(permissionResults) {
    const modal = document.getElementById('permission-modal');
    const statusContainer = document.getElementById('permission-status');
    const createTokenLink = document.getElementById('create-token-link');
    const proceedBtn = document.getElementById('proceed-anyway-btn');
    
    // Build permission status HTML
    let statusHTML = '';
    
    // Show detected scopes if available
    if (permissionResults.scopes && permissionResults.scopes.length > 0) {
        statusHTML += `
            <div class="detected-scopes">
                <div class="detected-scopes-title">Detected Token Scopes</div>
                <div class="detected-scopes-list">
                    ${permissionResults.scopes.map(s => `<span class="detected-scope">${s}</span>`).join('')}
                </div>
            </div>
        `;
    }
    
    // Show permission check results
    const permissions = [
        { 
            key: 'repo', 
            name: 'repo', 
            desc: 'Repository access', 
            granted: permissionResults.permissions.repo.granted,
            required: true
        },
        { 
            key: 'read_org', 
            name: 'read:org', 
            desc: 'Organization membership', 
            granted: permissionResults.permissions.read_org.granted,
            required: true
        },
        { 
            key: 'security_events', 
            name: 'security_events', 
            desc: 'Security events access', 
            granted: permissionResults.permissions.security_events.granted,
            required: false
        }
    ];
    
    statusHTML += '<div class="permission-checks">';
    permissions.forEach(perm => {
        const iconClass = perm.granted ? 'granted' : (perm.required ? 'missing' : 'optional');
        const icon = perm.granted ? '✓' : (perm.required ? '✗' : '⚠');
        statusHTML += `
            <div class="permission-item">
                <span class="permission-icon ${iconClass}">${icon}</span>
                <div class="permission-details">
                    <span class="permission-name">${perm.name}</span>
                    <span class="permission-desc">${perm.desc}</span>
                </div>
            </div>
        `;
    });
    statusHTML += '</div>';
    
    statusContainer.innerHTML = statusHTML;
    
    // Update create token link
    const tokenUrl = GitHubAPI.getTokenCreationUrl(AppState.host || 'https://github.com');
    createTokenLink.href = tokenUrl;
    
    // Show "proceed anyway" button only if we have some access
    if (permissionResults.permissions.repo.granted) {
        proceedBtn.classList.remove('hidden');
    } else {
        proceedBtn.classList.add('hidden');
    }
    
    // Show modal
    modal.classList.remove('hidden');
}

/**
 * Hide permission modal
 */
function hidePermissionModal() {
    const modal = document.getElementById('permission-modal');
    modal.classList.add('hidden');
}

/**
 * Setup permission modal event handlers
 */
function setupPermissionModalHandlers() {
    const retryBtn = document.getElementById('retry-auth-btn');
    const proceedBtn = document.getElementById('proceed-anyway-btn');
    const overlay = document.querySelector('#permission-modal .modal-overlay');
    
    retryBtn.addEventListener('click', () => {
        hidePermissionModal();
        DOM.tokenInput.value = '';
        DOM.tokenInput.focus();
    });
    
    proceedBtn.addEventListener('click', async () => {
        hidePermissionModal();
        showLoading('Loading with limited access...');
        
        // Show dashboard with limited functionality
        DOM.authScreen.classList.add('hidden');
        DOM.dashboard.classList.remove('hidden');
        
        // Update user info
        if (AppState.permissions?.user) {
            DOM.userAvatar.src = AppState.permissions.user.avatar_url;
            DOM.userName.textContent = AppState.permissions.user.login;
        }
        
        // Clear token from input for security
        DOM.tokenInput.value = '';
        
        // Fetch data with available permissions
        await fetchSecurityData();
        
        showToast('Running with limited permissions. Some features may not work.', 'warning');
    });
    
    // Close on overlay click
    overlay.addEventListener('click', () => {
        hidePermissionModal();
    });
}

/**
 * UI Helpers
 */
function showLoading(text = 'Loading...') {
    updateLoadingText(text);
    DOM.loadingOverlay.classList.remove('hidden');
}

function hideLoading() {
    DOM.loadingOverlay.classList.add('hidden');
}

function updateLoadingText(text) {
    if (DOM.loadingText) {
        DOM.loadingText.textContent = text;
    }
}

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    
    DOM.toastContainer.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'slideIn 0.3s ease reverse';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

