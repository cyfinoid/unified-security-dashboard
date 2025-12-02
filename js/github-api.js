/**
 * CYFINOID - GitHub API Integration
 * Handles all GitHub REST API calls for security data
 */

/**
 * Custom error for permission issues
 */
class PermissionError extends Error {
    constructor(message, statusCode, endpoint) {
        super(message);
        this.name = 'PermissionError';
        this.statusCode = statusCode;
        this.endpoint = endpoint;
    }
}

/**
 * Custom error for rate limit issues
 */
class RateLimitError extends Error {
    constructor(message, resetTime, remaining) {
        super(message);
        this.name = 'RateLimitError';
        this.resetTime = resetTime;
        this.remaining = remaining;
    }
}

// Required token scopes for full functionality
const REQUIRED_SCOPES = {
    'repo': {
        name: 'repo',
        description: 'Full control of private repositories',
        required: true,
        reason: 'Access repository security alerts'
    },
    'read:org': {
        name: 'read:org', 
        description: 'Read organization membership',
        required: true,
        reason: 'List organizations and their repositories'
    },
    'security_events': {
        name: 'security_events',
        description: 'Read and write security events',
        required: false, // Optional but recommended
        reason: 'Access code scanning alerts'
    }
};

class GitHubAPI {
    constructor(token, host = 'https://api.github.com') {
        this.token = token;
        this.host = host.replace(/\/$/, ''); // Remove trailing slash
        this.headers = {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28'
        };
        this.detectedScopes = [];
        this.scopesChecked = false;
        
        // Rate limit tracking
        this.rateLimit = {
            limit: 5000,        // Default GitHub limit for authenticated requests
            remaining: 5000,
            reset: null,
            used: 0
        };
        
        // Request throttling settings
        this.throttle = {
            minDelay: 100,           // Minimum delay between requests (ms)
            maxDelay: 2000,          // Maximum delay when approaching limit
            warningThreshold: 100,   // Warn when remaining < this
            criticalThreshold: 20,   // Slow down significantly when remaining < this
            lastRequestTime: 0
        };
        
        // Callbacks for rate limit events
        this.onRateLimitUpdate = null;
        this.onRateLimitWarning = null;
    }

    /**
     * Set callback for rate limit updates
     */
    setRateLimitCallback(onUpdate, onWarning) {
        this.onRateLimitUpdate = onUpdate;
        this.onRateLimitWarning = onWarning;
    }

    /**
     * Get current rate limit status
     */
    getRateLimitStatus() {
        const resetDate = this.rateLimit.reset ? new Date(this.rateLimit.reset * 1000) : null;
        const minutesUntilReset = resetDate ? Math.max(0, Math.ceil((resetDate - Date.now()) / 60000)) : null;
        
        return {
            ...this.rateLimit,
            resetDate,
            minutesUntilReset,
            percentRemaining: Math.round((this.rateLimit.remaining / this.rateLimit.limit) * 100),
            isLow: this.rateLimit.remaining < this.throttle.warningThreshold,
            isCritical: this.rateLimit.remaining < this.throttle.criticalThreshold
        };
    }

    /**
     * Calculate delay before next request based on rate limit status
     */
    calculateRequestDelay() {
        const { remaining } = this.rateLimit;
        const { minDelay, maxDelay, warningThreshold, criticalThreshold } = this.throttle;
        
        if (remaining <= 0) {
            // Rate limited - wait until reset
            const resetTime = this.rateLimit.reset ? (this.rateLimit.reset * 1000) - Date.now() : 60000;
            return Math.max(resetTime, 1000);
        }
        
        if (remaining < criticalThreshold) {
            // Critical - use maximum delay
            return maxDelay;
        }
        
        if (remaining < warningThreshold) {
            // Warning zone - gradually increase delay
            const ratio = (warningThreshold - remaining) / warningThreshold;
            return minDelay + (maxDelay - minDelay) * ratio;
        }
        
        // Normal operation - use minimum delay
        return minDelay;
    }

    /**
     * Wait for throttle delay
     */
    async throttleRequest() {
        const now = Date.now();
        const timeSinceLastRequest = now - this.throttle.lastRequestTime;
        const requiredDelay = this.calculateRequestDelay();
        
        if (timeSinceLastRequest < requiredDelay) {
            const waitTime = requiredDelay - timeSinceLastRequest;
            await new Promise(resolve => setTimeout(resolve, waitTime));
        }
        
        this.throttle.lastRequestTime = Date.now();
    }

    /**
     * Update rate limit info from response headers
     */
    updateRateLimitFromHeaders(response) {
        const limit = response.headers.get('X-RateLimit-Limit');
        const remaining = response.headers.get('X-RateLimit-Remaining');
        const reset = response.headers.get('X-RateLimit-Reset');
        const used = response.headers.get('X-RateLimit-Used');
        
        if (limit) this.rateLimit.limit = parseInt(limit, 10);
        if (remaining) this.rateLimit.remaining = parseInt(remaining, 10);
        if (reset) this.rateLimit.reset = parseInt(reset, 10);
        if (used) this.rateLimit.used = parseInt(used, 10);
        
        // Notify callback
        if (this.onRateLimitUpdate) {
            this.onRateLimitUpdate(this.getRateLimitStatus());
        }
        
        // Check for warning threshold
        if (this.rateLimit.remaining < this.throttle.warningThreshold && this.onRateLimitWarning) {
            this.onRateLimitWarning(this.getRateLimitStatus());
        }
    }

    /**
     * Make an authenticated request to GitHub API
     * Also captures OAuth scopes from response headers
     * Includes rate limit handling and request throttling
     */
    async request(endpoint, options = {}, retryCount = 0) {
        // Apply throttling before making request
        await this.throttleRequest();
        
        const url = `${this.host}${endpoint}`;
        const response = await fetch(url, {
            ...options,
            headers: {
                ...this.headers,
                ...options.headers
            }
        });

        // Always update rate limit info from headers
        this.updateRateLimitFromHeaders(response);

        // Capture OAuth scopes from response header (only available on github.com)
        const scopesHeader = response.headers.get('X-OAuth-Scopes');
        if (scopesHeader && !this.scopesChecked) {
            this.detectedScopes = scopesHeader.split(',').map(s => s.trim()).filter(Boolean);
            this.scopesChecked = true;
        }

        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            const errorMessage = error.message || `GitHub API error: ${response.status}`;
            
            // Handle rate limit exceeded (403 with rate limit message or 429)
            if (response.status === 403 && errorMessage.toLowerCase().includes('rate limit')) {
                const resetTime = this.rateLimit.reset;
                const waitTime = resetTime ? (resetTime * 1000) - Date.now() : 60000;
                
                // If we can wait and retry (< 5 minutes wait), do so
                if (waitTime > 0 && waitTime < 300000 && retryCount < 2) {
                    console.warn(`Rate limited. Waiting ${Math.ceil(waitTime / 1000)}s before retry...`);
                    await new Promise(resolve => setTimeout(resolve, waitTime + 1000));
                    return this.request(endpoint, options, retryCount + 1);
                }
                
                throw new RateLimitError(
                    `Rate limit exceeded. Resets in ${Math.ceil(waitTime / 60000)} minutes.`,
                    resetTime,
                    0
                );
            }
            
            // Handle secondary rate limits (429)
            if (response.status === 429) {
                const retryAfter = response.headers.get('Retry-After');
                const waitTime = retryAfter ? parseInt(retryAfter, 10) * 1000 : 60000;
                
                if (retryCount < 2) {
                    console.warn(`Secondary rate limit. Waiting ${waitTime / 1000}s...`);
                    await new Promise(resolve => setTimeout(resolve, waitTime));
                    return this.request(endpoint, options, retryCount + 1);
                }
                
                throw new RateLimitError(
                    'Secondary rate limit exceeded. Please try again later.',
                    null,
                    0
                );
            }
            
            // Check for permission-related errors (non-rate-limit 403)
            if (response.status === 403) {
                throw new PermissionError(errorMessage, response.status, endpoint);
            }
            if (response.status === 404 && endpoint.includes('security')) {
                throw new PermissionError(
                    'Security features not enabled or insufficient permissions',
                    response.status,
                    endpoint
                );
            }
            
            throw new Error(errorMessage);
        }

        return response.json();
    }

    /**
     * Paginate through all results
     */
    async paginatedRequest(endpoint, params = {}) {
        let results = [];
        let page = 1;
        const perPage = 100;

        while (true) {
            const separator = endpoint.includes('?') ? '&' : '?';
            const paginatedEndpoint = `${endpoint}${separator}per_page=${perPage}&page=${page}`;
            
            try {
                const data = await this.request(paginatedEndpoint);
                
                if (Array.isArray(data)) {
                    results = results.concat(data);
                    if (data.length < perPage) break;
                } else {
                    results.push(data);
                    break;
                }
                
                page++;
                
                // Safety limit
                if (page > 50) break;
            } catch (error) {
                console.warn(`Error fetching page ${page}:`, error.message);
                break;
            }
        }

        return results;
    }

    /**
     * Check token permissions by testing various endpoints
     */
    async checkPermissions() {
        const results = {
            valid: true,
            user: null,
            scopes: [],
            permissions: {
                repo: { granted: false, tested: false, error: null },
                read_org: { granted: false, tested: false, error: null },
                security_events: { granted: false, tested: false, error: null }
            },
            missingRequired: [],
            missingOptional: [],
            canProceed: false
        };

        // Test 1: Basic authentication (also gets scopes header)
        try {
            results.user = await this.request('/user');
            results.scopes = [...this.detectedScopes];
        } catch (error) {
            results.valid = false;
            results.error = 'Invalid token or authentication failed';
            return results;
        }

        // Test 2: Check repo access (try to list user repos)
        try {
            await this.request('/user/repos?per_page=1');
            results.permissions.repo.granted = true;
            results.permissions.repo.tested = true;
        } catch (error) {
            results.permissions.repo.tested = true;
            results.permissions.repo.error = error.message;
        }

        // Test 3: Check organization read access
        try {
            await this.request('/user/orgs?per_page=1');
            results.permissions.read_org.granted = true;
            results.permissions.read_org.tested = true;
        } catch (error) {
            results.permissions.read_org.tested = true;
            results.permissions.read_org.error = error.message;
        }

        // Test 4: Check security_events access (try on a known repo if available)
        // This is harder to test without a specific repo, so we check scopes
        if (this.detectedScopes.length > 0) {
            results.permissions.security_events.granted = 
                this.detectedScopes.includes('security_events') ||
                this.detectedScopes.includes('repo'); // repo scope includes security_events
            results.permissions.security_events.tested = true;
        }

        // Analyze results using scopes if available, otherwise use test results
        if (this.detectedScopes.length > 0) {
            // GitHub.com - we have actual scopes
            const hasRepo = this.detectedScopes.includes('repo') || 
                           this.detectedScopes.includes('public_repo');
            const hasReadOrg = this.detectedScopes.includes('read:org') || 
                              this.detectedScopes.includes('admin:org');
            const hasSecurityEvents = this.detectedScopes.includes('security_events') ||
                                     this.detectedScopes.includes('repo');

            if (!hasRepo) results.missingRequired.push(REQUIRED_SCOPES['repo']);
            if (!hasReadOrg) results.missingRequired.push(REQUIRED_SCOPES['read:org']);
            if (!hasSecurityEvents) results.missingOptional.push(REQUIRED_SCOPES['security_events']);

            results.permissions.repo.granted = hasRepo;
            results.permissions.read_org.granted = hasReadOrg;
            results.permissions.security_events.granted = hasSecurityEvents;
        } else {
            // GitHub Enterprise - rely on test results
            if (!results.permissions.repo.granted) {
                results.missingRequired.push(REQUIRED_SCOPES['repo']);
            }
            if (!results.permissions.read_org.granted) {
                results.missingRequired.push(REQUIRED_SCOPES['read:org']);
            }
        }

        // Determine if we can proceed
        results.canProceed = results.missingRequired.length === 0;

        return results;
    }

    /**
     * Get required scopes information
     */
    static getRequiredScopes() {
        return REQUIRED_SCOPES;
    }

    /**
     * Generate GitHub token creation URL
     */
    static getTokenCreationUrl(host = 'https://github.com') {
        const baseUrl = host.replace('api.github.com', 'github.com').replace('/api/v3', '');
        const scopes = Object.keys(REQUIRED_SCOPES).join(',');
        return `${baseUrl}/settings/tokens/new?scopes=${scopes}&description=Cyfinoid%20Security%20Dashboard`;
    }

    /**
     * Get authenticated user info
     */
    async getUser() {
        return this.request('/user');
    }

    /**
     * Get all organizations the user has access to
     */
    async getOrganizations() {
        return this.paginatedRequest('/user/orgs');
    }

    /**
     * Get all repositories for an organization
     */
    async getOrgRepos(org) {
        return this.paginatedRequest(`/orgs/${org}/repos`);
    }

    /**
     * Get all repositories the user has access to
     */
    async getUserRepos() {
        return this.paginatedRequest('/user/repos?type=all');
    }

    /**
     * Get Dependabot alerts for a repository
     * Note: Uses different endpoint structure and requires proper state handling
     */
    async getDependabotAlerts(owner, repo, state = 'open') {
        try {
            // Dependabot alerts use different state values: open, fixed, dismissed
            // For 'all', we need to omit the state parameter entirely
            let endpoint = `/repos/${owner}/${repo}/dependabot/alerts`;
            if (state && state !== 'all') {
                endpoint += `?state=${state}`;
            }
            const alerts = await this.paginatedRequest(endpoint);
            return Array.isArray(alerts) ? alerts : [];
        } catch (error) {
            // 403 might mean Dependabot is not enabled, 404 means no access
            if (error.statusCode === 403 || error.statusCode === 404) {
                // Silent fail - repo might not have Dependabot enabled
                return [];
            }
            console.warn(`Could not fetch Dependabot alerts for ${owner}/${repo}:`, error.message);
            return [];
        }
    }

    /**
     * Get Code Scanning alerts for a repository
     */
    async getCodeScanningAlerts(owner, repo, state = 'open') {
        try {
            let endpoint = `/repos/${owner}/${repo}/code-scanning/alerts`;
            if (state && state !== 'all') {
                endpoint += `?state=${state}`;
            }
            const alerts = await this.paginatedRequest(endpoint);
            return Array.isArray(alerts) ? alerts : [];
        } catch (error) {
            if (error.statusCode === 403 || error.statusCode === 404) {
                return [];
            }
            console.warn(`Could not fetch Code Scanning alerts for ${owner}/${repo}:`, error.message);
            return [];
        }
    }

    /**
     * Get Secret Scanning alerts for a repository
     */
    async getSecretScanningAlerts(owner, repo, state = 'open') {
        try {
            let endpoint = `/repos/${owner}/${repo}/secret-scanning/alerts`;
            if (state && state !== 'all') {
                endpoint += `?state=${state}`;
            }
            const alerts = await this.paginatedRequest(endpoint);
            return Array.isArray(alerts) ? alerts : [];
        } catch (error) {
            if (error.statusCode === 403 || error.statusCode === 404) {
                return [];
            }
            console.warn(`Could not fetch Secret Scanning alerts for ${owner}/${repo}:`, error.message);
            return [];
        }
    }

    /**
     * Get issues for a repository
     */
    async getRepoIssues(owner, repo, state = 'open') {
        try {
            const stateParam = state === 'all' ? 'all' : state;
            const endpoint = `/repos/${owner}/${repo}/issues?state=${stateParam}&per_page=100`;
            const issues = await this.paginatedRequest(endpoint);
            // Filter out pull requests (GitHub returns PRs in issues endpoint)
            return Array.isArray(issues) ? issues.filter(i => !i.pull_request) : [];
        } catch (error) {
            console.warn(`Could not fetch issues for ${owner}/${repo}:`, error.message);
            return [];
        }
    }

    /**
     * Get pull requests for a repository
     */
    async getRepoPullRequests(owner, repo, state = 'open') {
        try {
            const stateParam = state === 'all' ? 'all' : state;
            const endpoint = `/repos/${owner}/${repo}/pulls?state=${stateParam}&per_page=100`;
            const prs = await this.paginatedRequest(endpoint);
            return Array.isArray(prs) ? prs : [];
        } catch (error) {
            console.warn(`Could not fetch pull requests for ${owner}/${repo}:`, error.message);
            return [];
        }
    }

    /**
     * Get organization members for assignment
     */
    async getOrgMembers(org) {
        try {
            return await this.paginatedRequest(`/orgs/${org}/members`);
        } catch (error) {
            console.warn(`Could not fetch members for ${org}:`, error.message);
            return [];
        }
    }

    /**
     * Dismiss a Dependabot alert
     */
    async dismissDependabotAlert(owner, repo, alertNumber, reason, comment = '') {
        return this.request(`/repos/${owner}/${repo}/dependabot/alerts/${alertNumber}`, {
            method: 'PATCH',
            body: JSON.stringify({
                state: 'dismissed',
                dismissed_reason: reason,
                dismissed_comment: comment
            })
        });
    }

    /**
     * Dismiss a Code Scanning alert
     */
    async dismissCodeScanningAlert(owner, repo, alertNumber, reason, comment = '') {
        return this.request(`/repos/${owner}/${repo}/code-scanning/alerts/${alertNumber}`, {
            method: 'PATCH',
            body: JSON.stringify({
                state: 'dismissed',
                dismissed_reason: reason,
                dismissed_comment: comment
            })
        });
    }

    /**
     * Resolve a Secret Scanning alert
     */
    async resolveSecretScanningAlert(owner, repo, alertNumber, resolution) {
        return this.request(`/repos/${owner}/${repo}/secret-scanning/alerts/${alertNumber}`, {
            method: 'PATCH',
            body: JSON.stringify({
                state: 'resolved',
                resolution: resolution
            })
        });
    }

    /**
     * Assign an issue to a user
     */
    async assignIssue(owner, repo, issueNumber, assignees) {
        return this.request(`/repos/${owner}/${repo}/issues/${issueNumber}`, {
            method: 'PATCH',
            body: JSON.stringify({
                assignees: Array.isArray(assignees) ? assignees : [assignees]
            })
        });
    }

    /**
     * Add assignees to a pull request
     */
    async assignPullRequest(owner, repo, prNumber, assignees) {
        return this.request(`/repos/${owner}/${repo}/issues/${prNumber}/assignees`, {
            method: 'POST',
            body: JSON.stringify({
                assignees: Array.isArray(assignees) ? assignees : [assignees]
            })
        });
    }

    /**
     * Create an issue (useful for tracking security alerts)
     */
    async createIssue(owner, repo, title, body, labels = [], assignees = []) {
        return this.request(`/repos/${owner}/${repo}/issues`, {
            method: 'POST',
            body: JSON.stringify({
                title,
                body,
                labels,
                assignees
            })
        });
    }

    /**
     * Fetch all security data for accessible repositories
     */
    async fetchAllSecurityData(progressCallback = () => {}) {
        const data = {
            user: null,
            organizations: [],
            repositories: [],
            dependabotAlerts: [],
            codeScanningAlerts: [],
            secretScanningAlerts: [],
            issues: [],
            pullRequests: [],
            members: []
        };

        // Get user info
        progressCallback('Fetching user information...');
        data.user = await this.getUser();

        // Get organizations
        progressCallback('Fetching organizations...');
        data.organizations = await this.getOrganizations();

        // Get repos from organizations
        let allRepos = [];
        for (const org of data.organizations) {
            progressCallback(`Fetching repositories for ${org.login}...`);
            try {
                const repos = await this.getOrgRepos(org.login);
                allRepos = allRepos.concat(repos.filter(r => !r.archived));
            } catch (error) {
                console.warn(`Could not fetch repos for ${org.login}:`, error.message);
            }
        }

        // Also get user's personal repos
        progressCallback('Fetching personal repositories...');
        const userRepos = await this.getUserRepos();
        allRepos = allRepos.concat(userRepos.filter(r => !r.archived));

        // Deduplicate repos by full_name
        const repoMap = new Map();
        allRepos.forEach(repo => repoMap.set(repo.full_name, repo));
        data.repositories = Array.from(repoMap.values());

        // Fetch security alerts for each repository
        const totalRepos = data.repositories.length;
        let processedRepos = 0;

        for (const repo of data.repositories) {
            const [owner, repoName] = repo.full_name.split('/');
            processedRepos++;
            progressCallback(`Scanning ${repo.full_name} (${processedRepos}/${totalRepos})...`);

            // Fetch all data types in parallel
            const [dependabot, codeScanning, secretScanning, issues, pullRequests] = await Promise.all([
                this.getDependabotAlerts(owner, repoName, 'all'),
                this.getCodeScanningAlerts(owner, repoName, 'all'),
                this.getSecretScanningAlerts(owner, repoName, 'all'),
                this.getRepoIssues(owner, repoName, 'all'),
                this.getRepoPullRequests(owner, repoName, 'all')
            ]);

            // Add repository context to each item
            const enrichItem = (item) => ({
                ...item,
                repository: repo.full_name,
                owner: owner,
                repo: repoName,
                html_url: item.html_url || `${repo.html_url}`
            });

            data.dependabotAlerts = data.dependabotAlerts.concat(dependabot.map(enrichItem));
            data.codeScanningAlerts = data.codeScanningAlerts.concat(codeScanning.map(enrichItem));
            data.secretScanningAlerts = data.secretScanningAlerts.concat(secretScanning.map(enrichItem));
            data.issues = data.issues.concat(issues.map(enrichItem));
            data.pullRequests = data.pullRequests.concat(pullRequests.map(enrichItem));
        }

        // Fetch org members for assignment feature
        progressCallback('Fetching organization members...');
        for (const org of data.organizations) {
            const members = await this.getOrgMembers(org.login);
            data.members = data.members.concat(members.map(m => ({
                ...m,
                organization: org.login
            })));
        }

        // Deduplicate members
        const memberMap = new Map();
        data.members.forEach(m => memberMap.set(m.login, m));
        data.members = Array.from(memberMap.values());

        return data;
    }

    /**
     * Estimate API calls needed for a full scan
     */
    estimateApiCalls(repoCount) {
        // Per repo: 1 dependabot + 1 code scanning + 1 secret scanning = 3 calls
        // Plus: 1 user + 1 orgs list + org repos + org members
        const perRepoCallls = 3;
        const baseCallls = 10; // User, orgs, members, etc.
        return baseCallls + (repoCount * perRepoCallls);
    }

    /**
     * Check if we have enough rate limit for an operation
     */
    canProceedWithScan(repoCount) {
        const estimatedCalls = this.estimateApiCalls(repoCount);
        const status = this.getRateLimitStatus();
        
        return {
            canProceed: status.remaining >= estimatedCalls,
            estimatedCalls,
            remaining: status.remaining,
            shortfall: Math.max(0, estimatedCalls - status.remaining),
            minutesUntilReset: status.minutesUntilReset
        };
    }
}

// Export for use
window.GitHubAPI = GitHubAPI;
window.PermissionError = PermissionError;
window.RateLimitError = RateLimitError;
window.REQUIRED_SCOPES = REQUIRED_SCOPES;
