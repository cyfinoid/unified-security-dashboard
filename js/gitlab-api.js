/**
 * CYFINOID - GitLab API Integration
 * Handles all GitLab REST API calls for security data
 */

/**
 * Custom error for permission issues
 */
class GitLabPermissionError extends Error {
    constructor(message, statusCode, endpoint) {
        super(message);
        this.name = 'GitLabPermissionError';
        this.statusCode = statusCode;
        this.endpoint = endpoint;
    }
}

/**
 * Custom error for rate limit issues
 */
class GitLabRateLimitError extends Error {
    constructor(message, retryAfter, remaining) {
        super(message);
        this.name = 'GitLabRateLimitError';
        this.retryAfter = retryAfter;
        this.remaining = remaining;
    }
}

// Required token scopes for full functionality
const GITLAB_REQUIRED_SCOPES = {
    'api': {
        name: 'api',
        description: 'Full API access',
        required: true,
        reason: 'Access all GitLab resources including security data'
    },
    'read_api': {
        name: 'read_api',
        description: 'Read-only API access',
        required: false,
        reason: 'Alternative for read-only dashboards'
    },
    'read_user': {
        name: 'read_user',
        description: 'Read user information',
        required: false,
        reason: 'Get user profile and avatar'
    }
};

class GitLabAPI {
    constructor(token, host = 'https://gitlab.com') {
        this.token = token;
        this.host = host.replace(/\/$/, ''); // Remove trailing slash
        this.apiBase = `${this.host}/api/v4`;
        this.headers = {
            'PRIVATE-TOKEN': token,
            'Content-Type': 'application/json'
        };
        
        // Rate limit tracking
        this.rateLimit = {
            limit: 2000,        // GitLab default for authenticated requests
            remaining: 2000,
            reset: null,
            used: 0
        };
        
        // Request throttling settings
        this.throttle = {
            minDelay: 50,            // GitLab is generally more lenient
            maxDelay: 1000,
            warningThreshold: 200,
            criticalThreshold: 50,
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
     * Calculate delay before next request
     */
    calculateRequestDelay() {
        const { remaining } = this.rateLimit;
        const { minDelay, maxDelay, warningThreshold, criticalThreshold } = this.throttle;
        
        if (remaining <= 0) {
            const resetTime = this.rateLimit.reset ? (this.rateLimit.reset * 1000) - Date.now() : 60000;
            return Math.max(resetTime, 1000);
        }
        
        if (remaining < criticalThreshold) {
            return maxDelay;
        }
        
        if (remaining < warningThreshold) {
            const ratio = (warningThreshold - remaining) / warningThreshold;
            return minDelay + (maxDelay - minDelay) * ratio;
        }
        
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
        const limit = response.headers.get('RateLimit-Limit');
        const remaining = response.headers.get('RateLimit-Remaining');
        const reset = response.headers.get('RateLimit-Reset');
        
        if (limit) this.rateLimit.limit = parseInt(limit, 10);
        if (remaining) this.rateLimit.remaining = parseInt(remaining, 10);
        if (reset) this.rateLimit.reset = parseInt(reset, 10);
        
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
     * Make an authenticated request to GitLab API
     */
    async request(endpoint, options = {}, retryCount = 0) {
        await this.throttleRequest();
        
        const url = endpoint.startsWith('http') ? endpoint : `${this.apiBase}${endpoint}`;
        const response = await fetch(url, {
            ...options,
            headers: {
                ...this.headers,
                ...options.headers
            }
        });

        this.updateRateLimitFromHeaders(response);

        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            const errorMessage = error.message || error.error || `GitLab API error: ${response.status}`;
            
            // Handle rate limit (429)
            if (response.status === 429) {
                const retryAfter = response.headers.get('Retry-After');
                const waitTime = retryAfter ? parseInt(retryAfter, 10) * 1000 : 60000;
                
                if (retryCount < 2) {
                    console.warn(`Rate limited. Waiting ${waitTime / 1000}s...`);
                    await new Promise(resolve => setTimeout(resolve, waitTime));
                    return this.request(endpoint, options, retryCount + 1);
                }
                
                throw new GitLabRateLimitError(
                    'Rate limit exceeded. Please try again later.',
                    retryAfter,
                    0
                );
            }
            
            // Handle permission errors
            if (response.status === 401 || response.status === 403) {
                throw new GitLabPermissionError(errorMessage, response.status, endpoint);
            }
            
            if (response.status === 404) {
                // 404 might mean no access or feature not available
                return null;
            }
            
            throw new Error(errorMessage);
        }

        // Handle empty responses
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
            return response.json();
        }
        return null;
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
                
                if (!data) break;
                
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
     * Check token permissions
     */
    async checkPermissions() {
        const results = {
            valid: true,
            user: null,
            permissions: {
                api: { granted: false, tested: false, error: null },
                read_api: { granted: false, tested: false, error: null },
                read_user: { granted: false, tested: false, error: null }
            },
            missingRequired: [],
            missingOptional: [],
            canProceed: false
        };

        // Test basic authentication
        try {
            results.user = await this.request('/user');
            if (results.user) {
                results.permissions.read_user.granted = true;
                results.permissions.read_user.tested = true;
            }
        } catch (error) {
            if (error.statusCode === 401) {
                results.valid = false;
                results.error = 'Invalid token or authentication failed';
                return results;
            }
            results.permissions.read_user.tested = true;
            results.permissions.read_user.error = error.message;
        }

        // Test project access (indicates api or read_api scope)
        try {
            await this.request('/projects?per_page=1&membership=true');
            results.permissions.api.granted = true;
            results.permissions.api.tested = true;
            results.permissions.read_api.granted = true;
            results.permissions.read_api.tested = true;
        } catch (error) {
            results.permissions.api.tested = true;
            results.permissions.api.error = error.message;
        }

        // Determine if we can proceed
        results.canProceed = results.permissions.api.granted || results.permissions.read_api.granted;
        
        if (!results.canProceed) {
            results.missingRequired.push(GITLAB_REQUIRED_SCOPES['api']);
        }

        return results;
    }

    /**
     * Get required scopes information
     */
    static getRequiredScopes() {
        return GITLAB_REQUIRED_SCOPES;
    }

    /**
     * Generate GitLab token creation URL
     */
    static getTokenCreationUrl(host = 'https://gitlab.com') {
        return `${host}/-/user_settings/personal_access_tokens`;
    }

    /**
     * Get authenticated user info
     */
    async getUser() {
        return this.request('/user');
    }

    /**
     * Get all groups the user has access to
     */
    async getGroups() {
        return this.paginatedRequest('/groups?min_access_level=10');
    }

    /**
     * Get projects the user has access to
     */
    async getProjects(membership = true) {
        const membershipParam = membership ? '&membership=true' : '';
        return this.paginatedRequest(`/projects?statistics=true${membershipParam}`);
    }

    /**
     * Get projects for a specific group
     */
    async getGroupProjects(groupId) {
        return this.paginatedRequest(`/groups/${groupId}/projects?include_subgroups=true`);
    }

    /**
     * Get vulnerability findings for a project (requires Ultimate)
     * Returns vulnerabilities from security scans
     */
    async getProjectVulnerabilities(projectId, state = null) {
        try {
            let endpoint = `/projects/${projectId}/vulnerabilities`;
            if (state && state !== 'all') {
                endpoint += `?state=${state}`;
            }
            const vulnerabilities = await this.paginatedRequest(endpoint);
            return Array.isArray(vulnerabilities) ? vulnerabilities : [];
        } catch (error) {
            if (error.statusCode === 403 || error.statusCode === 404) {
                // Feature not available or no access
                return [];
            }
            console.warn(`Could not fetch vulnerabilities for project ${projectId}:`, error.message);
            return [];
        }
    }

    /**
     * Get vulnerability findings from pipeline security reports
     */
    async getProjectVulnerabilityFindings(projectId, pipelineId = null) {
        try {
            let endpoint = `/projects/${projectId}/vulnerability_findings`;
            if (pipelineId) {
                endpoint += `?pipeline_id=${pipelineId}`;
            }
            const findings = await this.paginatedRequest(endpoint);
            return Array.isArray(findings) ? findings : [];
        } catch (error) {
            // This endpoint requires Ultimate
            return [];
        }
    }

    /**
     * Get dependency list for a project (requires Ultimate)
     */
    async getProjectDependencies(projectId) {
        try {
            const dependencies = await this.paginatedRequest(`/projects/${projectId}/dependencies`);
            return Array.isArray(dependencies) ? dependencies : [];
        } catch (error) {
            return [];
        }
    }

    /**
     * Get project issues
     */
    async getProjectIssues(projectId, state = 'opened') {
        try {
            const stateParam = state === 'all' ? '' : `&state=${state}`;
            const issues = await this.paginatedRequest(`/projects/${projectId}/issues?per_page=100${stateParam}`);
            return Array.isArray(issues) ? issues : [];
        } catch (error) {
            console.warn(`Could not fetch issues for project ${projectId}:`, error.message);
            return [];
        }
    }

    /**
     * Get project merge requests
     */
    async getProjectMergeRequests(projectId, state = 'opened') {
        try {
            const stateParam = state === 'all' ? '' : `&state=${state}`;
            const mrs = await this.paginatedRequest(`/projects/${projectId}/merge_requests?per_page=100${stateParam}`);
            return Array.isArray(mrs) ? mrs : [];
        } catch (error) {
            console.warn(`Could not fetch merge requests for project ${projectId}:`, error.message);
            return [];
        }
    }

    /**
     * Get project pipelines
     */
    async getProjectPipelines(projectId, status = null) {
        try {
            let endpoint = `/projects/${projectId}/pipelines?per_page=20`;
            if (status && status !== 'all') {
                endpoint += `&status=${status}`;
            }
            const pipelines = await this.request(endpoint);
            return Array.isArray(pipelines) ? pipelines : [];
        } catch (error) {
            console.warn(`Could not fetch pipelines for project ${projectId}:`, error.message);
            return [];
        }
    }

    /**
     * Get pipeline details including jobs
     */
    async getPipelineDetails(projectId, pipelineId) {
        try {
            return await this.request(`/projects/${projectId}/pipelines/${pipelineId}`);
        } catch (error) {
            return null;
        }
    }

    /**
     * Get pipeline jobs
     */
    async getPipelineJobs(projectId, pipelineId) {
        try {
            const jobs = await this.paginatedRequest(`/projects/${projectId}/pipelines/${pipelineId}/jobs`);
            return Array.isArray(jobs) ? jobs : [];
        } catch (error) {
            return [];
        }
    }

    /**
     * Get security scan jobs from a pipeline
     */
    async getSecurityScanJobs(projectId, pipelineId) {
        const jobs = await this.getPipelineJobs(projectId, pipelineId);
        
        // Security-related job names
        const securityJobPatterns = [
            'sast', 'dast', 'dependency_scanning', 'container_scanning',
            'secret_detection', 'license_scanning', 'security', 'scan'
        ];
        
        return jobs.filter(job => {
            const jobName = job.name.toLowerCase();
            return securityJobPatterns.some(pattern => jobName.includes(pattern));
        });
    }

    /**
     * Get group members
     */
    async getGroupMembers(groupId) {
        try {
            return await this.paginatedRequest(`/groups/${groupId}/members`);
        } catch (error) {
            console.warn(`Could not fetch members for group ${groupId}:`, error.message);
            return [];
        }
    }

    /**
     * Get project members
     */
    async getProjectMembers(projectId) {
        try {
            return await this.paginatedRequest(`/projects/${projectId}/members`);
        } catch (error) {
            return [];
        }
    }

    /**
     * Update vulnerability state (dismiss, confirm, resolve)
     */
    async updateVulnerabilityState(vulnerabilityId, state) {
        return this.request(`/vulnerabilities/${vulnerabilityId}`, {
            method: 'PUT',
            body: JSON.stringify({ state })
        });
    }

    /**
     * Create an issue
     */
    async createIssue(projectId, title, description, labels = []) {
        return this.request(`/projects/${projectId}/issues`, {
            method: 'POST',
            body: JSON.stringify({
                title,
                description,
                labels: labels.join(',')
            })
        });
    }

    /**
     * Assign an issue
     */
    async assignIssue(projectId, issueIid, assigneeIds) {
        return this.request(`/projects/${projectId}/issues/${issueIid}`, {
            method: 'PUT',
            body: JSON.stringify({
                assignee_ids: Array.isArray(assigneeIds) ? assigneeIds : [assigneeIds]
            })
        });
    }

    /**
     * Assign a merge request
     */
    async assignMergeRequest(projectId, mrIid, assigneeIds) {
        return this.request(`/projects/${projectId}/merge_requests/${mrIid}`, {
            method: 'PUT',
            body: JSON.stringify({
                assignee_ids: Array.isArray(assigneeIds) ? assigneeIds : [assigneeIds]
            })
        });
    }

    /**
     * Fetch all security data
     */
    async fetchAllSecurityData(progressCallback = () => {}) {
        const data = {
            user: null,
            groups: [],
            projects: [],
            vulnerabilities: [],
            dependencyVulnerabilities: [],
            sastFindings: [],
            secretFindings: [],
            issues: [],
            mergeRequests: [],
            pipelines: [],
            members: []
        };

        // Get user info
        progressCallback('Fetching user information...');
        data.user = await this.getUser();

        // Get groups
        progressCallback('Fetching groups...');
        data.groups = await this.getGroups();

        // Get projects
        progressCallback('Fetching projects...');
        data.projects = await this.getProjects(true);

        // Fetch security data for each project
        const totalProjects = data.projects.length;
        let processedProjects = 0;

        for (const project of data.projects) {
            processedProjects++;
            progressCallback(`Scanning ${project.path_with_namespace} (${processedProjects}/${totalProjects})...`);

            // Add project context helper
            const enrichItem = (item, type) => ({
                ...item,
                project_id: project.id,
                project_name: project.name,
                project_path: project.path_with_namespace,
                project_web_url: project.web_url,
                scan_type: type
            });

            // Fetch vulnerabilities (requires Ultimate)
            const vulnerabilities = await this.getProjectVulnerabilities(project.id, 'detected');
            
            // Categorize vulnerabilities by scanner type
            vulnerabilities.forEach(vuln => {
                const enrichedVuln = enrichItem(vuln, vuln.report_type || 'unknown');
                
                switch (vuln.report_type) {
                    case 'dependency_scanning':
                        data.dependencyVulnerabilities.push(enrichedVuln);
                        break;
                    case 'sast':
                        data.sastFindings.push(enrichedVuln);
                        break;
                    case 'secret_detection':
                        data.secretFindings.push(enrichedVuln);
                        break;
                    default:
                        data.vulnerabilities.push(enrichedVuln);
                }
            });

            // Fetch issues (filter security-related)
            const issues = await this.getProjectIssues(project.id, 'all');
            data.issues = data.issues.concat(
                issues.map(i => enrichItem(i, 'issue'))
            );

            // Fetch merge requests
            const mrs = await this.getProjectMergeRequests(project.id, 'all');
            data.mergeRequests = data.mergeRequests.concat(
                mrs.map(mr => enrichItem(mr, 'merge_request'))
            );

            // Fetch recent pipelines
            const pipelines = await this.getProjectPipelines(project.id);
            
            // For recent pipelines, get security job info
            for (const pipeline of pipelines.slice(0, 3)) {
                const securityJobs = await this.getSecurityScanJobs(project.id, pipeline.id);
                data.pipelines.push({
                    ...pipeline,
                    project_id: project.id,
                    project_name: project.name,
                    project_path: project.path_with_namespace,
                    project_web_url: project.web_url,
                    security_jobs: securityJobs
                });
            }
        }

        // Fetch members from groups
        progressCallback('Fetching group members...');
        for (const group of data.groups) {
            const members = await this.getGroupMembers(group.id);
            data.members = data.members.concat(members.map(m => ({
                ...m,
                group_id: group.id,
                group_name: group.name
            })));
        }

        // Deduplicate members
        const memberMap = new Map();
        data.members.forEach(m => memberMap.set(m.id, m));
        data.members = Array.from(memberMap.values());

        return data;
    }

    /**
     * Estimate API calls needed
     */
    estimateApiCalls(projectCount) {
        // Per project: vulnerabilities + issues + MRs + pipelines + security jobs
        const perProjectCalls = 5;
        const baseCalls = 10;
        return baseCalls + (projectCount * perProjectCalls);
    }

    /**
     * Check if we can proceed with scan
     */
    canProceedWithScan(projectCount) {
        const estimatedCalls = this.estimateApiCalls(projectCount);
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
window.GitLabAPI = GitLabAPI;
window.GitLabPermissionError = GitLabPermissionError;
window.GitLabRateLimitError = GitLabRateLimitError;
window.GITLAB_REQUIRED_SCOPES = GITLAB_REQUIRED_SCOPES;

