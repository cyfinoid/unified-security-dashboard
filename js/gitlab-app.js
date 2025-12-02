/**
 * CYFINOID - GitLab Dashboard Application
 * Main application logic for GitLab Security Dashboard
 */

// Application State
const GitLabAppState = {
    api: null,
    data: null,
    charts: {},
    selectedGroup: 'all',
    actionLog: [],
    permissions: null,
    host: null
};

// DOM Elements Cache
const GitLabDOM = {};

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
    cacheDOM();
    setupEventListeners();
    setupPermissionModalHandlers();
});

/**
 * Cache DOM elements for performance
 */
function cacheDOM() {
    GitLabDOM.authScreen = document.getElementById('auth-screen');
    GitLabDOM.dashboard = document.getElementById('dashboard');
    GitLabDOM.loadingOverlay = document.getElementById('loading-overlay');
    GitLabDOM.loadingText = document.querySelector('.loading-text');
    GitLabDOM.authForm = document.getElementById('auth-form');
    GitLabDOM.tokenInput = document.getElementById('gitlab-token');
    GitLabDOM.hostInput = document.getElementById('gitlab-host');
    GitLabDOM.pageTitle = document.getElementById('page-title');
    GitLabDOM.groupFilter = document.getElementById('group-filter');
    GitLabDOM.userAvatar = document.getElementById('user-avatar');
    GitLabDOM.userName = document.getElementById('user-name');
    GitLabDOM.lastUpdated = document.getElementById('last-updated-time');
    GitLabDOM.toastContainer = document.getElementById('toast-container');
    GitLabDOM.navItems = document.querySelectorAll('.nav-item');
    GitLabDOM.viewSections = document.querySelectorAll('.view-section');
    
    // Rate limit elements
    GitLabDOM.rateLimitRemaining = document.getElementById('rate-limit-remaining');
    GitLabDOM.rateLimitTotal = document.getElementById('rate-limit-total');
    GitLabDOM.rateLimitFill = document.getElementById('rate-limit-fill');
    GitLabDOM.rateLimitIndicator = document.getElementById('rate-limit-indicator');
}

/**
 * Setup event listeners
 */
function setupEventListeners() {
    // Auth form submission
    GitLabDOM.authForm.addEventListener('submit', handleAuth);

    // Navigation
    GitLabDOM.navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const view = item.dataset.view;
            switchView(view);
        });
    });

    // Group filter
    GitLabDOM.groupFilter.addEventListener('change', (e) => {
        GitLabAppState.selectedGroup = e.target.value;
        updateAllViews();
    });

    // Refresh button
    document.getElementById('refresh-data').addEventListener('click', refreshData);

    // Logout button
    document.getElementById('logout-btn').addEventListener('click', logout);

    // Filter change handlers
    document.querySelectorAll('.filter-select').forEach(select => {
        select.addEventListener('change', updateCurrentView);
    });
}

/**
 * Toggle token visibility
 */
function toggleTokenVisibility() {
    const input = GitLabDOM.tokenInput;
    input.type = input.type === 'password' ? 'text' : 'password';
}
window.toggleTokenVisibility = toggleTokenVisibility;

/**
 * Update rate limit UI
 */
function updateRateLimitUI(status) {
    if (!GitLabDOM.rateLimitIndicator) return;
    
    GitLabDOM.rateLimitRemaining.textContent = status.remaining.toLocaleString();
    GitLabDOM.rateLimitTotal.textContent = status.limit.toLocaleString();
    
    const percent = status.percentRemaining;
    GitLabDOM.rateLimitFill.style.width = `${percent}%`;
    
    GitLabDOM.rateLimitIndicator.classList.remove('warning', 'critical');
    if (status.isCritical) {
        GitLabDOM.rateLimitIndicator.classList.add('critical');
    } else if (status.isLow) {
        GitLabDOM.rateLimitIndicator.classList.add('warning');
    }
}

/**
 * Handle authentication
 */
async function handleAuth(e) {
    e.preventDefault();
    
    const token = GitLabDOM.tokenInput.value.trim();
    const host = GitLabDOM.hostInput.value.trim() || 'https://gitlab.com';
    
    if (!token) {
        showToast('Please enter your GitLab token', 'error');
        return;
    }

    showLoading('Authenticating...');
    
    try {
        GitLabAppState.api = new GitLabAPI(token, host);
        GitLabAppState.host = host;
        
        // Set up rate limit callbacks
        GitLabAppState.api.setRateLimitCallback(updateRateLimitUI, (status) => {
            if (status.isCritical) {
                showToast(`⚠️ API rate limit critical: ${status.remaining} remaining`, 'error');
            }
        });
        
        // Check token permissions
        showLoading('Checking token permissions...');
        const permissionResults = await GitLabAppState.api.checkPermissions();
        
        if (!permissionResults.valid) {
            hideLoading();
            showToast('Invalid token or authentication failed', 'error');
            return;
        }
        
        GitLabAppState.permissions = permissionResults;
        
        if (!permissionResults.canProceed) {
            hideLoading();
            showPermissionModal(permissionResults);
            return;
        }
        
        // Clear token from input
        GitLabDOM.tokenInput.value = '';
        
        // Show dashboard
        GitLabDOM.authScreen.classList.add('hidden');
        GitLabDOM.dashboard.classList.remove('hidden');
        
        // Update user info
        if (permissionResults.user) {
            GitLabDOM.userAvatar.src = permissionResults.user.avatar_url || '';
            GitLabDOM.userName.textContent = permissionResults.user.username || permissionResults.user.name;
        }
        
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
        const initialStatus = GitLabAppState.api.getRateLimitStatus();
        updateRateLimitUI(initialStatus);
        
        GitLabAppState.data = await GitLabAppState.api.fetchAllSecurityData((progress) => {
            updateLoadingText(progress);
            updateRateLimitUI(GitLabAppState.api.getRateLimitStatus());
        });
        
        const finalStatus = GitLabAppState.api.getRateLimitStatus();
        updateRateLimitUI(finalStatus);
        
        // Populate group filter
        populateGroupFilter();
        
        // Update timestamp
        GitLabDOM.lastUpdated.textContent = new Date().toLocaleString();
        
        // Initialize all views
        updateAllViews();
        
        hideLoading();
        showToast('GitLab data loaded successfully', 'success');
        
    } catch (error) {
        console.error('Error fetching data:', error);
        showToast(`Error loading data: ${error.message}`, 'error');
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
 * Logout
 */
function logout() {
    GitLabAppState.api = null;
    GitLabAppState.data = null;
    GitLabAppState.permissions = null;
    GitLabAppState.host = null;
    
    GitLabDOM.dashboard.classList.add('hidden');
    GitLabDOM.authScreen.classList.remove('hidden');
    GitLabDOM.tokenInput.value = '';
    GitLabDOM.hostInput.value = 'https://gitlab.com';
    
    // Destroy all charts
    Object.values(GitLabAppState.charts).forEach(chart => {
        if (chart && typeof chart.destroy === 'function') {
            chart.destroy();
        }
    });
    GitLabAppState.charts = {};
    
    showToast('Logged out successfully', 'success');
}

/**
 * Populate group filter
 */
function populateGroupFilter() {
    const groups = new Set();
    
    GitLabAppState.data.projects.forEach(project => {
        if (project.namespace) {
            groups.add(project.namespace.full_path);
        }
    });
    
    GitLabDOM.groupFilter.innerHTML = '<option value="all">All Groups</option>';
    Array.from(groups).sort().forEach(group => {
        const option = document.createElement('option');
        option.value = group;
        option.textContent = group;
        GitLabDOM.groupFilter.appendChild(option);
    });
}

/**
 * Switch view
 */
function switchView(viewName) {
    GitLabDOM.navItems.forEach(item => {
        item.classList.toggle('active', item.dataset.view === viewName);
    });
    
    GitLabDOM.viewSections.forEach(section => {
        section.classList.toggle('active', section.id === `view-${viewName}`);
    });
    
    const titles = {
        'overview': 'Security Overview',
        'vulnerabilities': 'Security Vulnerabilities',
        'dependency': 'Dependency Scanning',
        'sast': 'SAST Findings',
        'secrets': 'Secret Detection',
        'issues': 'GitLab Issues',
        'merge-requests': 'Merge Requests',
        'pipelines': 'CI/CD Pipelines',
        'pareto': 'Pareto Analysis'
    };
    GitLabDOM.pageTitle.textContent = titles[viewName] || 'Dashboard';
    
    updateCurrentView();
}

/**
 * Get filtered data based on selected group
 */
function getFilteredData() {
    if (!GitLabAppState.data) return null;
    
    const groupFilter = GitLabAppState.selectedGroup;
    
    if (groupFilter === 'all') {
        return GitLabAppState.data;
    }
    
    const filteredProjectIds = new Set(
        GitLabAppState.data.projects
            .filter(p => p.namespace?.full_path === groupFilter || p.path_with_namespace.startsWith(groupFilter))
            .map(p => p.id)
    );
    
    return {
        ...GitLabAppState.data,
        projects: GitLabAppState.data.projects.filter(p => filteredProjectIds.has(p.id)),
        vulnerabilities: GitLabAppState.data.vulnerabilities.filter(v => filteredProjectIds.has(v.project_id)),
        dependencyVulnerabilities: GitLabAppState.data.dependencyVulnerabilities.filter(v => filteredProjectIds.has(v.project_id)),
        sastFindings: GitLabAppState.data.sastFindings.filter(v => filteredProjectIds.has(v.project_id)),
        secretFindings: GitLabAppState.data.secretFindings.filter(v => filteredProjectIds.has(v.project_id)),
        issues: GitLabAppState.data.issues.filter(i => filteredProjectIds.has(i.project_id)),
        mergeRequests: GitLabAppState.data.mergeRequests.filter(mr => filteredProjectIds.has(mr.project_id)),
        pipelines: GitLabAppState.data.pipelines.filter(p => filteredProjectIds.has(p.project_id))
    };
}

/**
 * Update all views
 */
function updateAllViews() {
    updateOverview();
    updateVulnerabilitiesView();
    updateDependencyView();
    updateSastView();
    updateSecretsView();
    updateIssuesView();
    updateMergeRequestsView();
    updatePipelinesView();
    updateParetoView();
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
        case 'vulnerabilities':
            updateVulnerabilitiesView();
            break;
        case 'dependency':
            updateDependencyView();
            break;
        case 'sast':
            updateSastView();
            break;
        case 'secrets':
            updateSecretsView();
            break;
        case 'issues':
            updateIssuesView();
            break;
        case 'merge-requests':
            updateMergeRequestsView();
            break;
        case 'pipelines':
            updatePipelinesView();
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
    
    // Combine all vulnerabilities
    const allVulns = [
        ...data.vulnerabilities,
        ...data.dependencyVulnerabilities,
        ...data.sastFindings,
        ...data.secretFindings
    ];
    
    // Count by severity
    const severityCounts = { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 };
    allVulns.forEach(vuln => {
        const severity = (vuln.severity || 'unknown').toLowerCase();
        if (severityCounts.hasOwnProperty(severity)) {
            severityCounts[severity]++;
        } else {
            severityCounts.unknown++;
        }
    });
    
    // Update stat cards
    document.getElementById('stat-critical').textContent = severityCounts.critical;
    document.getElementById('stat-high').textContent = severityCounts.high;
    document.getElementById('stat-medium').textContent = severityCounts.medium;
    document.getElementById('stat-low').textContent = severityCounts.low;
    
    // Update GitLab-specific stats
    document.getElementById('stat-projects').textContent = data.projects.length;
    document.getElementById('stat-pipelines').textContent = data.pipelines.length;
    document.getElementById('stat-mrs').textContent = data.mergeRequests.filter(mr => mr.state === 'opened').length;
    document.getElementById('stat-issues').textContent = data.issues.filter(i => i.state === 'opened').length;
    
    // Update charts
    updateOverviewCharts(data, allVulns);
    
    // Update recent vulnerabilities table
    updateRecentVulnsTable(allVulns);
}

/**
 * Update overview charts
 */
function updateOverviewCharts(data, allVulns) {
    // Destroy existing charts
    ['chart-by-type', 'chart-severity', 'chart-by-project'].forEach(id => {
        if (GitLabAppState.charts[id]) {
            GitLabAppState.charts[id].destroy();
        }
    });
    
    // Vulnerabilities by Type
    const typeCounts = {
        'Dependency': data.dependencyVulnerabilities.length,
        'SAST': data.sastFindings.length,
        'Secret Detection': data.secretFindings.length,
        'Other': data.vulnerabilities.length
    };
    
    const typeCtx = document.getElementById('chart-by-type').getContext('2d');
    GitLabAppState.charts['chart-by-type'] = ChartUtils.createDoughnutChart(
        typeCtx,
        Object.keys(typeCounts).filter(k => typeCounts[k] > 0),
        Object.values(typeCounts).filter(v => v > 0)
    );
    
    // Severity Distribution
    const severityCounts = { critical: 0, high: 0, medium: 0, low: 0 };
    allVulns.forEach(vuln => {
        const severity = (vuln.severity || 'unknown').toLowerCase();
        if (severityCounts.hasOwnProperty(severity)) {
            severityCounts[severity]++;
        }
    });
    
    const severityCtx = document.getElementById('chart-severity').getContext('2d');
    GitLabAppState.charts['chart-severity'] = ChartUtils.createSeverityChart(
        severityCtx,
        severityCounts.critical,
        severityCounts.high,
        severityCounts.medium,
        severityCounts.low
    );
    
    // Vulnerabilities by Project
    const projectCounts = {};
    allVulns.forEach(vuln => {
        const project = vuln.project_name || 'Unknown';
        projectCounts[project] = (projectCounts[project] || 0) + 1;
    });
    
    const sortedProjects = Object.entries(projectCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    const projectCtx = document.getElementById('chart-by-project').getContext('2d');
    GitLabAppState.charts['chart-by-project'] = ChartUtils.createHorizontalBarChart(
        projectCtx,
        sortedProjects.map(([project]) => project),
        sortedProjects.map(([, count]) => count)
    );
}

/**
 * Update recent vulnerabilities table
 */
function updateRecentVulnsTable(allVulns) {
    // Filter critical and high
    const criticalHighVulns = allVulns.filter(v => {
        const severity = (v.severity || '').toLowerCase();
        return severity === 'critical' || severity === 'high';
    }).sort((a, b) => {
        const dateA = new Date(a.detected_at || a.created_at);
        const dateB = new Date(b.detected_at || b.created_at);
        return dateB - dateA;
    }).slice(0, 20);
    
    document.getElementById('critical-high-count').textContent = criticalHighVulns.length;
    
    const tbody = document.getElementById('recent-vulns-body');
    tbody.innerHTML = criticalHighVulns.map(vuln => `
        <tr>
            <td><span class="severity-badge ${(vuln.severity || 'unknown').toLowerCase()}">${vuln.severity || 'Unknown'}</span></td>
            <td><span class="scan-type-badge ${(vuln.scan_type || 'unknown').toLowerCase()}">${getVulnTypeLabel(vuln.scan_type)}</span></td>
            <td>
                <div class="repo-name">
                    <span class="repo-repo">${vuln.project_name || 'Unknown'}</span>
                </div>
            </td>
            <td class="truncate">${escapeHtml(vuln.title || vuln.name || 'N/A')}</td>
            <td>${vuln.scanner?.name || vuln.report_type || 'N/A'}</td>
            <td>${formatDate(vuln.detected_at || vuln.created_at)}</td>
            <td>
                ${vuln.web_url ? `<a href="${vuln.web_url}" target="_blank" class="action-btn">View</a>` : '-'}
            </td>
        </tr>
    `).join('');
}

/**
 * Get vulnerability type label
 */
function getVulnTypeLabel(type) {
    const labels = {
        'dependency_scanning': 'Dependency',
        'sast': 'SAST',
        'secret_detection': 'Secret',
        'container_scanning': 'Container',
        'dast': 'DAST'
    };
    return labels[type] || type || 'Unknown';
}

/**
 * Update Vulnerabilities View
 */
function updateVulnerabilitiesView() {
    const data = getFilteredData();
    if (!data) return;
    
    const severityFilter = document.getElementById('vuln-severity-filter')?.value || 'all';
    const stateFilter = document.getElementById('vuln-state-filter')?.value || 'detected';
    
    // Combine all vulnerabilities
    let allVulns = [
        ...data.vulnerabilities,
        ...data.dependencyVulnerabilities,
        ...data.sastFindings,
        ...data.secretFindings
    ];
    
    // Apply filters
    if (severityFilter !== 'all') {
        allVulns = allVulns.filter(v => (v.severity || '').toLowerCase() === severityFilter);
    }
    if (stateFilter !== 'all') {
        allVulns = allVulns.filter(v => (v.state || '').toLowerCase() === stateFilter);
    }
    
    document.getElementById('vuln-count').textContent = allVulns.length;
    
    const tbody = document.getElementById('vulns-body');
    tbody.innerHTML = allVulns.slice(0, 100).map(vuln => `
        <tr>
            <td><input type="checkbox" data-vuln-id="${vuln.id}"></td>
            <td><span class="severity-badge ${(vuln.severity || 'unknown').toLowerCase()}">${vuln.severity || 'Unknown'}</span></td>
            <td>${vuln.project_name || 'Unknown'}</td>
            <td class="truncate">${escapeHtml(vuln.title || vuln.name || 'N/A')}</td>
            <td><span class="scan-type-badge ${(vuln.report_type || '').toLowerCase()}">${getVulnTypeLabel(vuln.report_type)}</span></td>
            <td><span class="state-badge ${(vuln.state || '').toLowerCase()}">${vuln.state || 'Unknown'}</span></td>
            <td>${formatDate(vuln.detected_at || vuln.created_at)}</td>
            <td>
                ${vuln.web_url ? `<a href="${vuln.web_url}" target="_blank" class="action-btn">View</a>` : '-'}
            </td>
        </tr>
    `).join('');
}

/**
 * Update Dependency View
 */
function updateDependencyView() {
    const data = getFilteredData();
    if (!data) return;
    
    const severityFilter = document.getElementById('dep-severity-filter')?.value || 'all';
    
    let depVulns = [...data.dependencyVulnerabilities];
    
    if (severityFilter !== 'all') {
        depVulns = depVulns.filter(v => (v.severity || '').toLowerCase() === severityFilter);
    }
    
    document.getElementById('dep-count').textContent = depVulns.length;
    
    // Update charts
    updateDependencyCharts(depVulns);
    
    // Update table
    const tbody = document.getElementById('dep-body');
    tbody.innerHTML = depVulns.slice(0, 100).map(vuln => `
        <tr>
            <td><input type="checkbox" data-vuln-id="${vuln.id}"></td>
            <td><span class="severity-badge ${(vuln.severity || 'unknown').toLowerCase()}">${vuln.severity || 'Unknown'}</span></td>
            <td>${vuln.project_name || 'Unknown'}</td>
            <td>${vuln.location?.dependency?.package?.name || 'N/A'}</td>
            <td class="truncate">${escapeHtml(vuln.title || vuln.name || 'N/A')}</td>
            <td><span class="state-badge ${(vuln.state || '').toLowerCase()}">${vuln.state || 'Unknown'}</span></td>
            <td>${formatDate(vuln.detected_at || vuln.created_at)}</td>
            <td>
                ${vuln.web_url ? `<a href="${vuln.web_url}" target="_blank" class="action-btn">View</a>` : '-'}
            </td>
        </tr>
    `).join('');
}

/**
 * Update Dependency Charts
 */
function updateDependencyCharts(depVulns) {
    ['chart-dep-packages', 'chart-dep-managers'].forEach(id => {
        if (GitLabAppState.charts[id]) {
            GitLabAppState.charts[id].destroy();
        }
    });
    
    // Top Vulnerable Packages
    const packageCounts = {};
    depVulns.forEach(vuln => {
        const pkg = vuln.location?.dependency?.package?.name || 'Unknown';
        packageCounts[pkg] = (packageCounts[pkg] || 0) + 1;
    });
    
    const topPackages = Object.entries(packageCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    if (topPackages.length > 0) {
        const packagesCtx = document.getElementById('chart-dep-packages').getContext('2d');
        GitLabAppState.charts['chart-dep-packages'] = ChartUtils.createHorizontalBarChart(
            packagesCtx,
            topPackages.map(([pkg]) => pkg),
            topPackages.map(([, count]) => count),
            ChartUtils.COLORS.red
        );
    }
    
    // Package Manager Distribution
    const managerCounts = {};
    depVulns.forEach(vuln => {
        const manager = vuln.location?.dependency?.package?.package_manager || 'Unknown';
        managerCounts[manager] = (managerCounts[manager] || 0) + 1;
    });
    
    if (Object.keys(managerCounts).length > 0) {
        const managersCtx = document.getElementById('chart-dep-managers').getContext('2d');
        GitLabAppState.charts['chart-dep-managers'] = ChartUtils.createDoughnutChart(
            managersCtx,
            Object.keys(managerCounts),
            Object.values(managerCounts)
        );
    }
}

/**
 * Update SAST View
 */
function updateSastView() {
    const data = getFilteredData();
    if (!data) return;
    
    const severityFilter = document.getElementById('sast-severity-filter')?.value || 'all';
    
    let sastVulns = [...data.sastFindings];
    
    if (severityFilter !== 'all') {
        sastVulns = sastVulns.filter(v => (v.severity || '').toLowerCase() === severityFilter);
    }
    
    document.getElementById('sast-count').textContent = sastVulns.length;
    
    // Update charts
    updateSastCharts(sastVulns);
    
    // Update table
    const tbody = document.getElementById('sast-body');
    tbody.innerHTML = sastVulns.slice(0, 100).map(vuln => `
        <tr>
            <td><input type="checkbox" data-vuln-id="${vuln.id}"></td>
            <td><span class="severity-badge ${(vuln.severity || 'unknown').toLowerCase()}">${vuln.severity || 'Unknown'}</span></td>
            <td>${vuln.project_name || 'Unknown'}</td>
            <td class="truncate">${escapeHtml(vuln.title || vuln.name || 'N/A')}</td>
            <td class="truncate">${vuln.location?.file || 'N/A'}</td>
            <td><span class="state-badge ${(vuln.state || '').toLowerCase()}">${vuln.state || 'Unknown'}</span></td>
            <td>${formatDate(vuln.detected_at || vuln.created_at)}</td>
            <td>
                ${vuln.web_url ? `<a href="${vuln.web_url}" target="_blank" class="action-btn">View</a>` : '-'}
            </td>
        </tr>
    `).join('');
}

/**
 * Update SAST Charts
 */
function updateSastCharts(sastVulns) {
    ['chart-sast-types', 'chart-sast-languages'].forEach(id => {
        if (GitLabAppState.charts[id]) {
            GitLabAppState.charts[id].destroy();
        }
    });
    
    // SAST Finding Types
    const typeCounts = {};
    sastVulns.forEach(vuln => {
        const type = vuln.identifiers?.[0]?.name || vuln.title?.split(':')[0] || 'Unknown';
        typeCounts[type] = (typeCounts[type] || 0) + 1;
    });
    
    const topTypes = Object.entries(typeCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    if (topTypes.length > 0) {
        const typesCtx = document.getElementById('chart-sast-types').getContext('2d');
        GitLabAppState.charts['chart-sast-types'] = ChartUtils.createHorizontalBarChart(
            typesCtx,
            topTypes.map(([type]) => type),
            topTypes.map(([, count]) => count),
            ChartUtils.COLORS.blue
        );
    }
    
    // Findings by Language
    const langCounts = {};
    sastVulns.forEach(vuln => {
        const file = vuln.location?.file || '';
        const ext = file.split('.').pop() || 'unknown';
        const lang = getLanguageFromExtension(ext);
        langCounts[lang] = (langCounts[lang] || 0) + 1;
    });
    
    if (Object.keys(langCounts).length > 0) {
        const langsCtx = document.getElementById('chart-sast-languages').getContext('2d');
        GitLabAppState.charts['chart-sast-languages'] = ChartUtils.createDoughnutChart(
            langsCtx,
            Object.keys(langCounts),
            Object.values(langCounts)
        );
    }
}

/**
 * Get language from file extension
 */
function getLanguageFromExtension(ext) {
    const mapping = {
        'js': 'JavaScript',
        'ts': 'TypeScript',
        'py': 'Python',
        'rb': 'Ruby',
        'java': 'Java',
        'go': 'Go',
        'php': 'PHP',
        'cs': 'C#',
        'cpp': 'C++',
        'c': 'C',
        'rs': 'Rust'
    };
    return mapping[ext.toLowerCase()] || ext;
}

/**
 * Update Secrets View
 */
function updateSecretsView() {
    const data = getFilteredData();
    if (!data) return;
    
    const stateFilter = document.getElementById('secret-state-filter')?.value || 'detected';
    
    let secrets = [...data.secretFindings];
    
    if (stateFilter !== 'all') {
        secrets = secrets.filter(s => (s.state || '').toLowerCase() === stateFilter);
    }
    
    document.getElementById('secrets-count').textContent = secrets.length;
    
    // Update charts
    updateSecretsCharts(secrets);
    
    // Update table
    const tbody = document.getElementById('secrets-body');
    tbody.innerHTML = secrets.slice(0, 100).map(secret => `
        <tr>
            <td><input type="checkbox" data-vuln-id="${secret.id}"></td>
            <td>${secret.identifiers?.[0]?.name || 'Secret'}</td>
            <td>${secret.project_name || 'Unknown'}</td>
            <td class="truncate">${escapeHtml(secret.title || secret.name || 'N/A')}</td>
            <td class="truncate">${secret.location?.file || 'N/A'}</td>
            <td><span class="state-badge ${(secret.state || '').toLowerCase()}">${secret.state || 'Unknown'}</span></td>
            <td>${formatDate(secret.detected_at || secret.created_at)}</td>
            <td>
                ${secret.web_url ? `<a href="${secret.web_url}" target="_blank" class="action-btn">View</a>` : '-'}
            </td>
        </tr>
    `).join('');
}

/**
 * Update Secrets Charts
 */
function updateSecretsCharts(secrets) {
    ['chart-secret-types', 'chart-secret-status'].forEach(id => {
        if (GitLabAppState.charts[id]) {
            GitLabAppState.charts[id].destroy();
        }
    });
    
    // Secret Types
    const typeCounts = {};
    secrets.forEach(secret => {
        const type = secret.identifiers?.[0]?.name || 'Unknown Secret';
        typeCounts[type] = (typeCounts[type] || 0) + 1;
    });
    
    if (Object.keys(typeCounts).length > 0) {
        const typesCtx = document.getElementById('chart-secret-types').getContext('2d');
        GitLabAppState.charts['chart-secret-types'] = ChartUtils.createDoughnutChart(
            typesCtx,
            Object.keys(typeCounts),
            Object.values(typeCounts)
        );
    }
    
    // Resolution Status
    const stateCounts = {};
    secrets.forEach(secret => {
        const state = secret.state || 'Unknown';
        stateCounts[state] = (stateCounts[state] || 0) + 1;
    });
    
    if (Object.keys(stateCounts).length > 0) {
        const statusCtx = document.getElementById('chart-secret-status').getContext('2d');
        GitLabAppState.charts['chart-secret-status'] = ChartUtils.createDoughnutChart(
            statusCtx,
            Object.keys(stateCounts),
            Object.values(stateCounts)
        );
    }
}

/**
 * Update Issues View
 */
function updateIssuesView() {
    const data = getFilteredData();
    if (!data) return;
    
    const stateFilter = document.getElementById('issues-state-filter')?.value || 'opened';
    const labelFilter = document.getElementById('issues-label-filter')?.value || 'all';
    
    let issues = [...data.issues];
    
    if (stateFilter !== 'all') {
        issues = issues.filter(i => i.state === stateFilter);
    }
    
    if (labelFilter !== 'all') {
        issues = issues.filter(i => 
            i.labels?.some(l => l.toLowerCase().includes(labelFilter.toLowerCase()))
        );
    }
    
    document.getElementById('issues-count').textContent = issues.length;
    
    const tbody = document.getElementById('issues-body');
    tbody.innerHTML = issues.slice(0, 100).map(issue => {
        const labels = issue.labels || [];
        const assignees = issue.assignees || [];
        
        return `
            <tr>
                <td><input type="checkbox" data-issue-iid="${issue.iid}" data-project-id="${issue.project_id}"></td>
                <td><span class="pr-state ${issue.state}">${issue.state}</span></td>
                <td>${issue.project_name || 'Unknown'}</td>
                <td class="truncate">
                    <a href="${issue.web_url}" target="_blank" class="link">${escapeHtml(issue.title)}</a>
                </td>
                <td>
                    <div class="label-list">
                        ${labels.slice(0, 3).map(l => `
                            <span class="label-tag">${l}</span>
                        `).join('')}
                        ${labels.length > 3 ? `<span class="label-tag">+${labels.length - 3}</span>` : ''}
                    </div>
                </td>
                <td>
                    <div class="assignee-list">
                        ${assignees.slice(0, 3).map(a => `
                            <img src="${a.avatar_url}" alt="${a.username}" class="assignee-avatar" title="${a.username}">
                        `).join('')}
                        ${assignees.length === 0 ? '<span style="color: var(--text-secondary); font-size: 12px;">Unassigned</span>' : ''}
                    </div>
                </td>
                <td>${formatDate(issue.created_at)}</td>
                <td>
                    <a href="${issue.web_url}" target="_blank" class="action-btn">View</a>
                </td>
            </tr>
        `;
    }).join('');
}

/**
 * Update Merge Requests View
 */
function updateMergeRequestsView() {
    const data = getFilteredData();
    if (!data) return;
    
    const stateFilter = document.getElementById('mrs-state-filter')?.value || 'opened';
    
    let mrs = [...data.mergeRequests];
    
    if (stateFilter !== 'all') {
        mrs = mrs.filter(mr => mr.state === stateFilter);
    }
    
    document.getElementById('mrs-count').textContent = mrs.length;
    
    const tbody = document.getElementById('mrs-body');
    tbody.innerHTML = mrs.slice(0, 100).map(mr => {
        const author = mr.author;
        const reviewers = mr.reviewers || [];
        const pipelineStatus = mr.head_pipeline?.status || 'none';
        
        return `
            <tr>
                <td><input type="checkbox" data-mr-iid="${mr.iid}" data-project-id="${mr.project_id}"></td>
                <td><span class="mr-state ${mr.state}">${mr.state}</span></td>
                <td>${mr.project_name || 'Unknown'}</td>
                <td class="truncate">
                    <a href="${mr.web_url}" target="_blank" class="link">${escapeHtml(mr.title)}</a>
                </td>
                <td>
                    ${author ? `<img src="${author.avatar_url}" alt="${author.username}" class="assignee-avatar" title="${author.username}">` : ''}
                    <span style="margin-left: 8px; font-size: 12px;">${author?.username || 'Unknown'}</span>
                </td>
                <td>
                    <div class="assignee-list">
                        ${reviewers.slice(0, 3).map(r => `
                            <img src="${r.avatar_url}" alt="${r.username}" class="assignee-avatar" title="${r.username}">
                        `).join('')}
                        ${reviewers.length === 0 ? '<span style="color: var(--text-secondary); font-size: 12px;">None</span>' : ''}
                    </div>
                </td>
                <td><span class="pipeline-status ${pipelineStatus}"><span class="status-dot ${pipelineStatus}"></span> ${pipelineStatus}</span></td>
                <td>${formatDate(mr.created_at)}</td>
                <td>
                    <a href="${mr.web_url}" target="_blank" class="action-btn">View</a>
                </td>
            </tr>
        `;
    }).join('');
}

/**
 * Update Pipelines View
 */
function updatePipelinesView() {
    const data = getFilteredData();
    if (!data) return;
    
    const statusFilter = document.getElementById('pipeline-status-filter')?.value || 'all';
    
    let pipelines = [...data.pipelines];
    
    if (statusFilter !== 'all') {
        pipelines = pipelines.filter(p => p.status === statusFilter);
    }
    
    document.getElementById('pipelines-count').textContent = pipelines.length;
    
    // Update charts
    updatePipelineCharts(pipelines);
    
    // Update table
    const tbody = document.getElementById('pipelines-body');
    tbody.innerHTML = pipelines.slice(0, 50).map(pipeline => {
        const securityJobs = pipeline.security_jobs || [];
        const duration = pipeline.duration ? formatDuration(pipeline.duration) : 'N/A';
        
        return `
            <tr>
                <td><span class="pipeline-status ${pipeline.status}"><span class="status-dot ${pipeline.status}"></span> ${pipeline.status}</span></td>
                <td>${pipeline.project_name || 'Unknown'}</td>
                <td>${pipeline.ref || 'N/A'}</td>
                <td class="truncate"><code>${pipeline.sha?.substring(0, 8) || 'N/A'}</code></td>
                <td>
                    <div class="security-jobs-list">
                        ${securityJobs.length > 0 ? securityJobs.map(job => `
                            <span class="security-job-badge ${job.status}">${job.name}</span>
                        `).join('') : '<span style="color: var(--text-secondary); font-size: 11px;">None</span>'}
                    </div>
                </td>
                <td>${duration}</td>
                <td>${formatDate(pipeline.created_at)}</td>
                <td>
                    <a href="${pipeline.web_url}" target="_blank" class="action-btn">View</a>
                </td>
            </tr>
        `;
    }).join('');
}

/**
 * Update Pipeline Charts
 */
function updatePipelineCharts(pipelines) {
    ['chart-pipeline-status', 'chart-security-jobs'].forEach(id => {
        if (GitLabAppState.charts[id]) {
            GitLabAppState.charts[id].destroy();
        }
    });
    
    // Pipeline Status Distribution
    const statusCounts = {};
    pipelines.forEach(p => {
        statusCounts[p.status] = (statusCounts[p.status] || 0) + 1;
    });
    
    if (Object.keys(statusCounts).length > 0) {
        const statusCtx = document.getElementById('chart-pipeline-status').getContext('2d');
        GitLabAppState.charts['chart-pipeline-status'] = ChartUtils.createDoughnutChart(
            statusCtx,
            Object.keys(statusCounts),
            Object.values(statusCounts)
        );
    }
    
    // Security Jobs Status
    const jobStatusCounts = { passed: 0, failed: 0, running: 0, pending: 0 };
    pipelines.forEach(p => {
        (p.security_jobs || []).forEach(job => {
            if (jobStatusCounts.hasOwnProperty(job.status)) {
                jobStatusCounts[job.status]++;
            }
        });
    });
    
    const hasJobs = Object.values(jobStatusCounts).some(v => v > 0);
    if (hasJobs) {
        const jobsCtx = document.getElementById('chart-security-jobs').getContext('2d');
        GitLabAppState.charts['chart-security-jobs'] = ChartUtils.createDoughnutChart(
            jobsCtx,
            Object.keys(jobStatusCounts).filter(k => jobStatusCounts[k] > 0),
            Object.values(jobStatusCounts).filter(v => v > 0)
        );
    }
}

/**
 * Update Pareto View
 */
function updateParetoView() {
    const data = getFilteredData();
    if (!data) return;
    
    const allVulns = [
        ...data.vulnerabilities,
        ...data.dependencyVulnerabilities,
        ...data.sastFindings,
        ...data.secretFindings
    ];
    
    // Pareto by Project
    updateParetoByProject(allVulns);
    
    // Pareto by Dependency
    updateParetoByDependency(data.dependencyVulnerabilities);
    
    // Pareto by Type
    updateParetoByType(allVulns);
}

/**
 * Update Pareto by Project
 */
function updateParetoByProject(vulns) {
    const projectCounts = {};
    vulns.forEach(v => {
        const project = v.project_name || 'Unknown';
        projectCounts[project] = (projectCounts[project] || 0) + 1;
    });
    
    const sorted = Object.entries(projectCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    if (GitLabAppState.charts['chart-pareto-projects']) {
        GitLabAppState.charts['chart-pareto-projects'].destroy();
    }
    
    if (sorted.length > 0) {
        const ctx = document.getElementById('chart-pareto-projects').getContext('2d');
        GitLabAppState.charts['chart-pareto-projects'] = ChartUtils.createParetoChart(
            ctx,
            sorted.map(([project]) => project),
            sorted.map(([, count]) => count)
        );
    }
    
    const total = vulns.length;
    const insight = total > 0 ? ChartUtils.calculateParetoInsight(sorted.map(([, count]) => count), total) : null;
    document.getElementById('pareto-projects-insight').textContent = 
        insight ? insight.message : 'No vulnerabilities found';
    
    const list = document.getElementById('pareto-projects-list');
    let cumulative = 0;
    list.innerHTML = sorted.map(([project, count]) => {
        cumulative += count;
        const percent = total > 0 ? ((cumulative / total) * 100).toFixed(1) : 0;
        return `
            <div class="pareto-item">
                <span class="pareto-item-name">${project}</span>
                <span class="pareto-item-value">${count}</span>
                <span class="pareto-item-percent">${percent}%</span>
            </div>
        `;
    }).join('');
}

/**
 * Update Pareto by Dependency
 */
function updateParetoByDependency(vulns) {
    const depCounts = {};
    vulns.forEach(v => {
        const dep = v.location?.dependency?.package?.name || 'Unknown';
        depCounts[dep] = (depCounts[dep] || 0) + 1;
    });
    
    const sorted = Object.entries(depCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    if (GitLabAppState.charts['chart-pareto-deps']) {
        GitLabAppState.charts['chart-pareto-deps'].destroy();
    }
    
    if (sorted.length > 0) {
        const ctx = document.getElementById('chart-pareto-deps').getContext('2d');
        GitLabAppState.charts['chart-pareto-deps'] = ChartUtils.createParetoChart(
            ctx,
            sorted.map(([dep]) => dep),
            sorted.map(([, count]) => count)
        );
    }
    
    const total = vulns.length;
    const insight = total > 0 ? ChartUtils.calculateParetoInsight(sorted.map(([, count]) => count), total) : null;
    document.getElementById('pareto-deps-insight').textContent = 
        insight ? insight.message : 'No dependency vulnerabilities found';
    
    const list = document.getElementById('pareto-deps-list');
    let cumulative = 0;
    list.innerHTML = sorted.map(([dep, count]) => {
        cumulative += count;
        const percent = total > 0 ? ((cumulative / total) * 100).toFixed(1) : 0;
        return `
            <div class="pareto-item">
                <span class="pareto-item-name">${dep}</span>
                <span class="pareto-item-value">${count}</span>
                <span class="pareto-item-percent">${percent}%</span>
            </div>
        `;
    }).join('');
}

/**
 * Update Pareto by Type
 */
function updateParetoByType(vulns) {
    const typeCounts = {};
    vulns.forEach(v => {
        const type = v.identifiers?.[0]?.name || v.title?.split(':')[0] || getVulnTypeLabel(v.report_type);
        typeCounts[type] = (typeCounts[type] || 0) + 1;
    });
    
    const sorted = Object.entries(typeCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    if (GitLabAppState.charts['chart-pareto-types']) {
        GitLabAppState.charts['chart-pareto-types'].destroy();
    }
    
    if (sorted.length > 0) {
        const ctx = document.getElementById('chart-pareto-types').getContext('2d');
        GitLabAppState.charts['chart-pareto-types'] = ChartUtils.createParetoChart(
            ctx,
            sorted.map(([type]) => type),
            sorted.map(([, count]) => count)
        );
    }
    
    const total = vulns.length;
    const insight = total > 0 ? ChartUtils.calculateParetoInsight(sorted.map(([, count]) => count), total) : null;
    document.getElementById('pareto-types-insight').textContent = 
        insight ? insight.message : 'No vulnerabilities found';
    
    const list = document.getElementById('pareto-types-list');
    let cumulative = 0;
    list.innerHTML = sorted.map(([type, count]) => {
        cumulative += count;
        const percent = total > 0 ? ((cumulative / total) * 100).toFixed(1) : 0;
        return `
            <div class="pareto-item">
                <span class="pareto-item-name">${type}</span>
                <span class="pareto-item-value">${count}</span>
                <span class="pareto-item-percent">${percent}%</span>
            </div>
        `;
    }).join('');
}

/**
 * Export Report
 */
function exportReport(format) {
    const data = getFilteredData();
    if (!data) return;
    
    const allVulns = [
        ...data.vulnerabilities,
        ...data.dependencyVulnerabilities,
        ...data.sastFindings,
        ...data.secretFindings
    ];
    
    const exportData = allVulns.map(vuln => ({
        type: vuln.report_type || 'unknown',
        project: vuln.project_path || vuln.project_name,
        severity: vuln.severity,
        state: vuln.state,
        title: vuln.title || vuln.name,
        scanner: vuln.scanner?.name || vuln.report_type,
        detected_at: vuln.detected_at || vuln.created_at,
        url: vuln.web_url
    }));
    
    let content;
    let filename;
    let mimeType;
    
    if (format === 'csv') {
        const headers = Object.keys(exportData[0] || {}).join(',');
        const rows = exportData.map(row => 
            Object.values(row).map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(',')
        );
        content = [headers, ...rows].join('\n');
        filename = `gitlab-security-report-${new Date().toISOString().split('T')[0]}.csv`;
        mimeType = 'text/csv';
    } else {
        content = JSON.stringify(exportData, null, 2);
        filename = `gitlab-security-report-${new Date().toISOString().split('T')[0]}.json`;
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
    
    showToast(`Exported ${exportData.length} vulnerabilities to ${filename}`, 'success');
}
window.exportReport = exportReport;

/**
 * Show permission modal
 */
function showPermissionModal(permissionResults) {
    const modal = document.getElementById('permission-modal');
    const statusContainer = document.getElementById('permission-status');
    const createTokenLink = document.getElementById('create-token-link');
    
    let statusHTML = '<div class="permission-checks">';
    
    const permissions = [
        { 
            key: 'api', 
            name: 'api', 
            desc: 'Full API access', 
            granted: permissionResults.permissions.api.granted,
            required: true
        },
        { 
            key: 'read_api', 
            name: 'read_api', 
            desc: 'Read-only API access', 
            granted: permissionResults.permissions.read_api.granted,
            required: false
        },
        { 
            key: 'read_user', 
            name: 'read_user', 
            desc: 'Read user information', 
            granted: permissionResults.permissions.read_user.granted,
            required: false
        }
    ];
    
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
    
    createTokenLink.href = GitLabAPI.getTokenCreationUrl(GitLabAppState.host || 'https://gitlab.com');
    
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
 * Setup permission modal handlers
 */
function setupPermissionModalHandlers() {
    const retryBtn = document.getElementById('retry-auth-btn');
    const overlay = document.querySelector('#permission-modal .modal-overlay');
    
    retryBtn.addEventListener('click', () => {
        hidePermissionModal();
        GitLabDOM.tokenInput.value = '';
        GitLabDOM.tokenInput.focus();
    });
    
    overlay.addEventListener('click', () => {
        hidePermissionModal();
    });
}

/**
 * UI Helpers
 */
function showLoading(text = 'Loading...') {
    updateLoadingText(text);
    GitLabDOM.loadingOverlay.classList.remove('hidden');
}

function hideLoading() {
    GitLabDOM.loadingOverlay.classList.add('hidden');
}

function updateLoadingText(text) {
    if (GitLabDOM.loadingText) {
        GitLabDOM.loadingText.textContent = text;
    }
}

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    
    GitLabDOM.toastContainer.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'slideIn 0.3s ease reverse';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

function formatDate(dateString) {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
    });
}

function formatDuration(seconds) {
    if (!seconds) return 'N/A';
    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
    return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

