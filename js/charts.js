/**
 * CYFINOID - Chart Configurations
 * Chart.js configurations with Cyfinoid branding
 */

// Cyfinoid Brand Colors
const COLORS = {
    primary: '#50c878',
    primarySoft: 'rgba(80, 200, 120, 0.2)',
    yellow: '#fdcb52',
    red: '#d63c53',
    blue: '#466fe0',
    greenSoft: '#7fd1b9',
    dirtyYellow: '#b6a189',
    gray: '#8a8f98',
    darkBg: '#1e1e1e',
    textLight: '#fafafa'
};

// Severity Colors
const SEVERITY_COLORS = {
    critical: '#d63c53',
    high: '#e67e22',
    medium: '#fdcb52',
    low: '#7fd1b9'
};

// Chart color palette
const CHART_PALETTE = [
    '#50c878', '#466fe0', '#fdcb52', '#d63c53', 
    '#7fd1b9', '#b6a189', '#9b59b6', '#3498db',
    '#e74c3c', '#2ecc71', '#f39c12', '#1abc9c'
];

// Global Chart.js defaults
Chart.defaults.color = COLORS.gray;
Chart.defaults.borderColor = 'rgba(42, 42, 42, 0.8)';
Chart.defaults.font.family = 'Sen, sans-serif';

/**
 * Create a doughnut chart for alert distribution
 */
function createDoughnutChart(ctx, labels, data, title = '') {
    return new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: CHART_PALETTE.slice(0, labels.length),
                borderColor: COLORS.darkBg,
                borderWidth: 2,
                hoverOffset: 8
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '65%',
            plugins: {
                legend: {
                    position: 'right',
                    labels: {
                        padding: 15,
                        usePointStyle: true,
                        pointStyle: 'circle',
                        font: {
                            size: 12
                        }
                    }
                },
                tooltip: {
                    backgroundColor: COLORS.darkBg,
                    titleColor: COLORS.textLight,
                    bodyColor: COLORS.gray,
                    borderColor: COLORS.primary,
                    borderWidth: 1,
                    padding: 12,
                    displayColors: true,
                    callbacks: {
                        label: function(context) {
                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const percentage = ((context.raw / total) * 100).toFixed(1);
                            return `${context.label}: ${context.raw} (${percentage}%)`;
                        }
                    }
                }
            }
        }
    });
}

/**
 * Create a horizontal bar chart
 */
function createHorizontalBarChart(ctx, labels, data, color = COLORS.primary) {
    return new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: color,
                borderColor: color,
                borderWidth: 0,
                borderRadius: 4,
                barThickness: 20
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: COLORS.darkBg,
                    titleColor: COLORS.textLight,
                    bodyColor: COLORS.gray,
                    borderColor: COLORS.primary,
                    borderWidth: 1,
                    padding: 12
                }
            },
            scales: {
                x: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(42, 42, 42, 0.5)',
                        drawBorder: false
                    },
                    ticks: {
                        font: {
                            size: 11
                        }
                    }
                },
                y: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        font: {
                            size: 11
                        },
                        callback: function(value, index) {
                            const label = this.getLabelForValue(value);
                            return label.length > 25 ? label.substring(0, 25) + '...' : label;
                        }
                    }
                }
            }
        }
    });
}

/**
 * Create a vertical bar chart for org comparison
 */
function createBarChart(ctx, labels, datasets) {
    return new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: datasets.map((ds, i) => ({
                label: ds.label,
                data: ds.data,
                backgroundColor: CHART_PALETTE[i],
                borderColor: CHART_PALETTE[i],
                borderWidth: 0,
                borderRadius: 4
            }))
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        padding: 15,
                        usePointStyle: true,
                        pointStyle: 'circle',
                        font: {
                            size: 12
                        }
                    }
                },
                tooltip: {
                    backgroundColor: COLORS.darkBg,
                    titleColor: COLORS.textLight,
                    bodyColor: COLORS.gray,
                    borderColor: COLORS.primary,
                    borderWidth: 1,
                    padding: 12
                }
            },
            scales: {
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        font: {
                            size: 11
                        },
                        callback: function(value, index) {
                            const label = this.getLabelForValue(value);
                            return label.length > 15 ? label.substring(0, 15) + '...' : label;
                        }
                    }
                },
                y: {
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(42, 42, 42, 0.5)',
                        drawBorder: false
                    },
                    ticks: {
                        font: {
                            size: 11
                        }
                    }
                }
            }
        }
    });
}

/**
 * Create a severity distribution chart
 */
function createSeverityChart(ctx, criticalCount, highCount, mediumCount, lowCount) {
    return new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Critical', 'High', 'Medium', 'Low'],
            datasets: [{
                data: [criticalCount, highCount, mediumCount, lowCount],
                backgroundColor: [
                    SEVERITY_COLORS.critical,
                    SEVERITY_COLORS.high,
                    SEVERITY_COLORS.medium,
                    SEVERITY_COLORS.low
                ],
                borderColor: COLORS.darkBg,
                borderWidth: 2,
                hoverOffset: 8
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '65%',
            plugins: {
                legend: {
                    position: 'right',
                    labels: {
                        padding: 15,
                        usePointStyle: true,
                        pointStyle: 'circle',
                        font: {
                            size: 12
                        }
                    }
                },
                tooltip: {
                    backgroundColor: COLORS.darkBg,
                    titleColor: COLORS.textLight,
                    bodyColor: COLORS.gray,
                    borderColor: COLORS.primary,
                    borderWidth: 1,
                    padding: 12
                }
            }
        }
    });
}

/**
 * Create a Pareto chart (bar + cumulative line)
 */
function createParetoChart(ctx, labels, values) {
    // Calculate cumulative percentages
    const total = values.reduce((a, b) => a + b, 0);
    let cumulative = 0;
    const cumulativePercentages = values.map(v => {
        cumulative += v;
        return (cumulative / total) * 100;
    });

    return new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [
                {
                    type: 'bar',
                    label: 'Count',
                    data: values,
                    backgroundColor: COLORS.primary,
                    borderColor: COLORS.primary,
                    borderWidth: 0,
                    borderRadius: 4,
                    yAxisID: 'y'
                },
                {
                    type: 'line',
                    label: 'Cumulative %',
                    data: cumulativePercentages,
                    borderColor: COLORS.red,
                    backgroundColor: 'transparent',
                    borderWidth: 2,
                    pointBackgroundColor: COLORS.red,
                    pointBorderColor: COLORS.darkBg,
                    pointBorderWidth: 2,
                    pointRadius: 4,
                    tension: 0.3,
                    yAxisID: 'y1'
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: COLORS.darkBg,
                    titleColor: COLORS.textLight,
                    bodyColor: COLORS.gray,
                    borderColor: COLORS.primary,
                    borderWidth: 1,
                    padding: 12,
                    callbacks: {
                        label: function(context) {
                            if (context.datasetIndex === 0) {
                                return `Count: ${context.raw}`;
                            } else {
                                return `Cumulative: ${context.raw.toFixed(1)}%`;
                            }
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        font: {
                            size: 10
                        },
                        maxRotation: 45,
                        callback: function(value, index) {
                            const label = this.getLabelForValue(value);
                            return label.length > 12 ? label.substring(0, 12) + '...' : label;
                        }
                    }
                },
                y: {
                    type: 'linear',
                    position: 'left',
                    beginAtZero: true,
                    grid: {
                        color: 'rgba(42, 42, 42, 0.5)',
                        drawBorder: false
                    },
                    ticks: {
                        font: {
                            size: 11
                        }
                    }
                },
                y1: {
                    type: 'linear',
                    position: 'right',
                    min: 0,
                    max: 100,
                    grid: {
                        display: false
                    },
                    ticks: {
                        font: {
                            size: 11
                        },
                        callback: function(value) {
                            return value + '%';
                        }
                    }
                }
            }
        }
    });
}

/**
 * Calculate Pareto insights
 */
function calculateParetoInsight(values, total) {
    // Find how many items contribute to 80% of issues
    const sorted = [...values].sort((a, b) => b - a);
    let cumulative = 0;
    let count = 0;
    const target = total * 0.8;
    
    for (const val of sorted) {
        cumulative += val;
        count++;
        if (cumulative >= target) break;
    }
    
    const percentage = ((count / values.length) * 100).toFixed(0);
    return {
        count,
        total: values.length,
        percentage,
        message: `${percentage}% of sources cause 80% of issues`
    };
}

// Export functions
window.ChartUtils = {
    COLORS,
    SEVERITY_COLORS,
    CHART_PALETTE,
    createDoughnutChart,
    createHorizontalBarChart,
    createBarChart,
    createSeverityChart,
    createParetoChart,
    calculateParetoInsight
};

