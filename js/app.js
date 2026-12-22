// Main OKR Visualizer Application
class OKRApp {
    constructor() {
        this.data = null;
        this.dragDropManager = null;
        this.currentEditingObjective = null;
        this.currentEditingKeyResult = null;
        this.currentObjectiveId = null;
        // Board shows one season at a time and always opens on this season
        this.seasonFilter = 'this';
        localStorage.removeItem('okr-visualizer-season-filter'); // choice is no longer remembered

        this.init();
    }

    init() {
        // Load data from storage
        this.loadData();
        
        // Initialize drag and drop
        this.dragDropManager = new DragDropManager(this);
        
        // Set up event listeners
        this.setupEventListeners();
        
        // Render initial UI
        this.renderObjectives();
        
        console.log('OKR Visualizer initialized');
    }

    loadData() {
        this.data = window.okrStorage.loadData();
        if (this.repairKeyResultIds()) {
            this.saveData();
        }
    }

    // Every key result needs its own id, or marking one marks others too.
    // Gives a fresh id to any key result whose id is missing or already taken.
    repairKeyResultIds() {
        const allKeyResults = this.data.objectives.flatMap(obj => obj.keyResults || []);
        const validIds = allKeyResults.map(kr => kr.id).filter(id => Number.isInteger(id));
        let nextId = Math.max(this.data.nextKeyResultId || 1, ...validIds.map(id => id + 1), 1);
        const seen = new Set();
        let changed = false;

        this.data.objectives.forEach(objective => {
            objective.keyResults = objective.keyResults || [];
            objective.keyResults.forEach(kr => {
                if (!Number.isInteger(kr.id) || seen.has(kr.id)) {
                    kr.id = nextId++;
                    changed = true;
                }
                seen.add(kr.id);
                if (kr.objectiveId !== objective.id) {
                    kr.objectiveId = objective.id;
                    changed = true;
                }
            });
        });

        if (this.data.nextKeyResultId !== nextId) {
            this.data.nextKeyResultId = nextId;
            changed = true;
        }
        return changed;
    }

    saveData() {
        window.okrStorage.saveData(this.data);
    }

    // Season filter: 'this' shows this season's key results, 'last' only last season's
    isKeyResultVisible(keyResult) {
        return this.seasonFilter === 'last' ? !!keyResult.lastSeason : !keyResult.lastSeason;
    }

    visibleKeyResults(objective) {
        return objective.keyResults.filter(kr => this.isKeyResultVisible(kr));
    }

    // The key results shown on an objective's card, in screen order
    sortedVisibleKeyResults(objective) {
        return this.visibleKeyResults(objective).sort((a, b) => (a.order || a.id) - (b.order || b.id));
    }

    // Objectives with only the key results the season filter keeps (copies; never saved)
    getVisibleObjectives() {
        return this.data.objectives.map(objective => ({
            ...objective,
            keyResults: this.visibleKeyResults(objective)
        }));
    }

    setSeasonFilter(filter) {
        this.seasonFilter = filter === 'last' ? 'last' : 'this';
        this.updateSeasonFilterButtons();
        this.renderObjectives();
    }

    updateSeasonFilterButtons() {
        document.querySelectorAll('.season-filter button').forEach(button => {
            button.setAttribute('aria-checked', String(button.dataset.season === this.seasonFilter));
        });
    }

    setupEventListeners() {
        // Add objective button
        document.getElementById('add-objective-btn').addEventListener('click', () => {
            this.showObjectiveModal();
        });

        // Export/Import buttons
        document.getElementById('export-btn').addEventListener('click', () => {
            this.exportData();
        });

        document.getElementById('import-file').addEventListener('change', (e) => {
            this.importData(e.target.files[0]);
        });

        document.getElementById('print-btn').addEventListener('click', () => {
            this.printOKRs();
        });

        document.getElementById('print-ppt-btn').addEventListener('click', () => {
            this.printForPowerPoint();
        });

        // Season filter
        document.querySelectorAll('.season-filter button').forEach(button => {
            button.addEventListener('click', () => this.setSeasonFilter(button.dataset.season));
        });
        this.updateSeasonFilterButtons();

        // Modal event listeners
        this.setupModalEventListeners();
    }

    setupModalEventListeners() {
        // Objective modal
        const objectiveModal = document.getElementById('objective-modal');
        const objectiveForm = document.getElementById('objective-form');
        const cancelObjectiveBtn = document.getElementById('cancel-objective');
        
        // Close modal events
        objectiveModal.querySelector('.close').addEventListener('click', () => {
            this.hideObjectiveModal();
        });
        
        cancelObjectiveBtn.addEventListener('click', () => {
            this.hideObjectiveModal();
        });

        // Form submission
        objectiveForm.addEventListener('submit', (e) => {
            e.preventDefault();
            this.saveObjective();
        });

        // Key result modal
        const keyResultModal = document.getElementById('keyresult-modal');
        const keyResultForm = document.getElementById('keyresult-form');
        const cancelKeyResultBtn = document.getElementById('cancel-keyresult');
        
        // Close modal events
        keyResultModal.querySelector('.close').addEventListener('click', () => {
            this.hideKeyResultModal();
        });
        
        cancelKeyResultBtn.addEventListener('click', () => {
            this.hideKeyResultModal();
        });

        // Form submission
        keyResultForm.addEventListener('submit', (e) => {
            e.preventDefault();
            this.saveKeyResult();
        });

        // Close modals when clicking outside
        window.addEventListener('click', (e) => {
            if (e.target === objectiveModal) {
                this.hideObjectiveModal();
            }
            if (e.target === keyResultModal) {
                this.hideKeyResultModal();
            }
        });
    }

    renderObjectives() {
        const container = document.getElementById('objectives-container');
        
        // Clear existing content
        container.innerHTML = '';
        
        // Make container a drop zone for objective reordering
        this.dragDropManager.makeObjectivesDropZone(container);
        
        if (this.data.objectives.length === 0) {
            this.renderEmptyState(container);
            return;
        }
        
        // Sort objectives by order
        const sortedObjectives = [...this.data.objectives].sort((a, b) => (a.order || a.id) - (b.order || b.id));
        
        sortedObjectives.forEach(objective => {
            const objectiveElement = this.createObjectiveElement(objective);
            container.appendChild(objectiveElement);
        });
    }

    renderEmptyState(container) {
        const emptyState = document.createElement('div');
        emptyState.className = 'empty-state';
        emptyState.innerHTML = `
            <h3>No objectives yet</h3>
            <p>Choose "Add objective" to start your OKR strategy map, or import a JSON file.</p>
        `;
        container.appendChild(emptyState);
    }

    createObjectiveElement(objective) {
        const objectiveCard = document.createElement('div');
        objectiveCard.className = 'objective-card';
        objectiveCard.dataset.objectiveId = objective.id;
        
        // Calculate key results summary (only what the season filter shows)
        const shownKeyResults = this.visibleKeyResults(objective);
        const hiddenCount = objective.keyResults.length - shownKeyResults.length;
        const totalKeyResults = shownKeyResults.length;
        const doneKeyResults = shownKeyResults.filter(kr => kr.status === 'done').length;
        const progressPercent = totalKeyResults > 0 ? Math.round((doneKeyResults / totalKeyResults) * 100) : 0;
        
        objectiveCard.innerHTML = `
            <div class="objective-header">
                <div class="objective-title">${this.escapeHtml(objective.title)}</div>
                <div class="objective-progress">
                    <small>${doneKeyResults}/${totalKeyResults} key results done (${progressPercent}%)</small>
                    <div class="objective-controls">
                        <button class="btn btn-small btn-outline edit-objective" title="Edit objective">
                            <svg class="icon"><use href="#i-pen"/></svg>Edit
                        </button>
                        <button class="btn btn-small btn-outline delete-objective" title="Delete objective and its key results">
                            <svg class="icon"><use href="#i-trash"/></svg>Delete
                        </button>
                    </div>
                </div>
                <div class="progress-bar"><div class="progress-bar-fill" style="width: ${progressPercent}%"></div></div>
            </div>
            <div class="key-results">
                <div class="key-results-header">
                    <span class="key-results-title">Key Results</span>
                    <button class="btn btn-small btn-secondary add-key-result" title="Add key result">
                        <svg class="icon"><use href="#i-plus"/></svg>Add key result
                    </button>
                </div>
                <div class="key-results-list" data-objective-id="${objective.id}">
                    ${this.renderKeyResults(this.sortedVisibleKeyResults(objective), hiddenCount)}
                </div>
            </div>
        `;
        
        // Add event listeners
        this.addObjectiveEventListeners(objectiveCard, objective);
        
        // Make objective draggable
        this.dragDropManager.makeObjectiveDraggable(objectiveCard, objective);
        
        // Make key results list a drop zone
        const keyResultsList = objectiveCard.querySelector('.key-results-list');
        this.dragDropManager.makeKeyResultsDropZone(keyResultsList, objective.id);
        
        return objectiveCard;
    }

    renderKeyResults(keyResults, hiddenCount = 0) {
        if (keyResults.length === 0) {
            if (hiddenCount > 0) {
                const noun = hiddenCount === 1 ? 'key result is' : 'key results are';
                const other = this.seasonFilter === 'last' ? 'this season' : 'last season';
                const otherLabel = this.seasonFilter === 'last' ? 'This season' : 'Last season';
                return `<div class="empty-key-results">${hiddenCount} ${noun} from ${other}. Switch to ${otherLabel} to see them.</div>`;
            }
            if (this.seasonFilter === 'last') {
                return '<div class="empty-key-results">No key results from last season.</div>';
            }
            return '<div class="empty-key-results">No key results yet. Add one to get started!</div>';
        }
        
        return keyResults.map(kr => this.createKeyResultHTML(kr)).join('');
    }

    createKeyResultHTML(keyResult) {
        const statusLabels = {
            'not-started': 'Not Started',
            'committed': 'Committed',
            'on-track': 'On Track',
            'behind': 'Behind',
            'at-risk': 'At Risk',
            'done': 'Done'
        };

        const typeClass = keyResult.type ? keyResult.type.toLowerCase().replace('/', '-') : 'del';
        const isNew = keyResult.isNew ? 'active' : '';
        const starTitle = keyResult.isNew ? 'Unmark as new' : 'Mark as new';
        const lastSeasonClass = keyResult.lastSeason ? 'last-season' : '';
        const isLastSeason = !!keyResult.lastSeason;

        return `
            <div class="key-result-item ${keyResult.status} ${typeClass} ${lastSeasonClass}" data-kr-id="${keyResult.id}" data-objective-id="${keyResult.objectiveId}">
                <div class="key-result-content">
                    <div class="key-result-title-row">
                        <div class="key-result-title">${this.escapeHtml(keyResult.title)}</div>
                        <button class="star-btn ${isNew}" title="${starTitle}" aria-label="${starTitle}">★</button>
                    </div>
                    <div class="key-result-meta">
                        <div class="key-result-type ${typeClass}">${keyResult.type || 'DEL'}</div>
                        <div class="key-result-status ${keyResult.status}">
                            ${statusLabels[keyResult.status]}
                        </div>
                    </div>
                </div>
                <div class="key-result-footer">
                <div class="kr-season" role="group" aria-label="Season of this key result">
                    <button type="button" class="kr-season-btn" data-season="this" aria-pressed="${!isLastSeason}" draggable="false">This season</button>
                    <button type="button" class="kr-season-btn" data-season="last" aria-pressed="${isLastSeason}" draggable="false">Last season</button>
                </div>
                <div class="key-result-controls">
                    <button class="btn btn-small btn-secondary btn-icon edit-key-result" title="Edit key result" aria-label="Edit key result"><svg class="icon"><use href="#i-pen"/></svg></button>
                    <button class="btn btn-small btn-danger btn-icon delete-key-result" title="Delete key result" aria-label="Delete key result"><svg class="icon"><use href="#i-trash"/></svg></button>
                </div>
                </div>
            </div>
        `;
    }

    addObjectiveEventListeners(objectiveCard, objective) {
        // Edit objective
        objectiveCard.querySelector('.edit-objective').addEventListener('click', (e) => {
            e.stopPropagation();
            this.showObjectiveModal(objective);
        });

        // Delete objective
        objectiveCard.querySelector('.delete-objective').addEventListener('click', (e) => {
            e.stopPropagation();
            this.deleteObjective(objective.id);
        });

        // Add key result
        objectiveCard.querySelector('.add-key-result').addEventListener('click', (e) => {
            e.stopPropagation();
            this.showKeyResultModal(null, objective.id);
        });

        // Key result event listeners
        // Each card is bound to the very object it was drawn from (same order as renderKeyResults)
        const shownKeyResults = this.sortedVisibleKeyResults(objective);
        objectiveCard.querySelectorAll('.key-result-item').forEach((krElement, index) => {
            const keyResult = shownKeyResults[index];
            
            if (keyResult) {
                // Make key result draggable
                this.dragDropManager.makeKeyResultDraggable(krElement, keyResult);
                
                // Toggle new star
                krElement.querySelector('.star-btn').addEventListener('click', (e) => {
                    e.stopPropagation();
                    keyResult.isNew = !keyResult.isNew;
                    this.saveData();
                    this.renderObjectives();
                });

                // Season switch: This season / Last season, for this key result only
                krElement.querySelectorAll('.kr-season-btn').forEach(button => {
                    button.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const lastSeason = button.dataset.season === 'last';
                        if (!!keyResult.lastSeason === lastSeason) return;
                        keyResult.lastSeason = lastSeason;
                        this.saveData();
                        this.renderObjectives();
                        if (!this.isKeyResultVisible(keyResult)) {
                            const where = lastSeason ? 'Last season' : 'This season';
                            this.showNotification(`Moved to ${where.toLowerCase()}. Switch to ${where} to see it.`, 'info');
                        }
                    });
                });

                // Edit key result
                krElement.querySelector('.edit-key-result').addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.showKeyResultModal(keyResult, objective.id);
                });

                // Delete key result
                krElement.querySelector('.delete-key-result').addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.deleteKeyResult(keyResult.id, objective.id);
                });
            }
        });
    }

    showObjectiveModal(objective = null) {
        this.currentEditingObjective = objective;
        const modal = document.getElementById('objective-modal');
        const titleInput = document.getElementById('objective-title');
        const modalTitle = document.getElementById('modal-title');
        
        if (objective) {
            modalTitle.textContent = 'Edit objective';
            titleInput.value = objective.title;
        } else {
            modalTitle.textContent = 'Add objective';
            titleInput.value = '';
        }
        
        modal.style.display = 'block';
        titleInput.focus();
    }

    hideObjectiveModal() {
        document.getElementById('objective-modal').style.display = 'none';
        this.currentEditingObjective = null;
    }

    saveObjective() {
        const title = document.getElementById('objective-title').value.trim();
        
        if (!title) {
            alert('Please enter an objective title');
            return;
        }
        
        if (this.currentEditingObjective) {
            // Edit existing objective
            this.currentEditingObjective.title = title;
        } else {
            // Create new objective
            const newObjective = {
                id: this.data.nextObjectiveId++,
                title: title,
                keyResults: [],
                order: this.data.objectives.length + 1,
                createdAt: new Date().toISOString()
            };
            
            this.data.objectives.push(newObjective);
        }
        
        this.saveData();
        this.renderObjectives();
        this.hideObjectiveModal();
    }

    showKeyResultModal(keyResult = null, objectiveId = null) {
        this.currentEditingKeyResult = keyResult;
        this.currentObjectiveId = objectiveId;
        
        const modal = document.getElementById('keyresult-modal');
        const titleInput = document.getElementById('keyresult-title');
        const statusSelect = document.getElementById('keyresult-status');
        const typeSelect = document.getElementById('keyresult-type');
        const seasonSelect = document.getElementById('keyresult-season');
        const modalTitle = document.getElementById('kr-modal-title');
        
        if (keyResult) {
            modalTitle.textContent = 'Edit key result';
            titleInput.value = keyResult.title;
            statusSelect.value = keyResult.status;
            typeSelect.value = keyResult.type || 'DEL';
            seasonSelect.value = keyResult.lastSeason ? 'last' : 'this';
        } else {
            modalTitle.textContent = 'Add key result';
            titleInput.value = '';
            statusSelect.value = 'not-started';
            typeSelect.value = 'DEL';
            // New key results start in the season on screen, so they don't vanish when saved
            seasonSelect.value = this.seasonFilter;
        }
        
        modal.style.display = 'block';
        titleInput.focus();
    }

    hideKeyResultModal() {
        document.getElementById('keyresult-modal').style.display = 'none';
        this.currentEditingKeyResult = null;
        this.currentObjectiveId = null;
    }

    saveKeyResult() {
        const title = document.getElementById('keyresult-title').value.trim();
        const status = document.getElementById('keyresult-status').value;
        const type = document.getElementById('keyresult-type').value;
        const lastSeason = document.getElementById('keyresult-season').value === 'last';
        
        if (!title) {
            alert('Please enter a key result title');
            return;
        }
        
        if (this.currentEditingKeyResult) {
            // Edit existing key result
            this.currentEditingKeyResult.title = title;
            this.currentEditingKeyResult.status = status;
            this.currentEditingKeyResult.type = type;
            this.currentEditingKeyResult.lastSeason = lastSeason;
        } else {
            // Create new key result
            const objective = this.data.objectives.find(obj => obj.id === this.currentObjectiveId);
            if (objective) {
                const newKeyResult = {
                    id: this.data.nextKeyResultId++,
                    title: title,
                    status: status,
                    type: type,
                    lastSeason: lastSeason,
                    objectiveId: this.currentObjectiveId,
                    order: objective.keyResults.length + 1,
                    createdAt: new Date().toISOString()
                };
                
                objective.keyResults.push(newKeyResult);
            }
        }
        
        this.saveData();
        this.renderObjectives();
        this.hideKeyResultModal();
    }

    deleteObjective(objectiveId) {
        if (confirm('Are you sure you want to delete this objective and all its key results?')) {
            this.data.objectives = this.data.objectives.filter(obj => obj.id !== objectiveId);
            this.saveData();
            this.renderObjectives();
        }
    }

    deleteKeyResult(keyResultId, objectiveId) {
        if (confirm('Are you sure you want to delete this key result?')) {
            const objective = this.data.objectives.find(obj => obj.id === objectiveId);
            if (objective) {
                objective.keyResults = objective.keyResults.filter(kr => kr.id !== keyResultId);
                this.saveData();
                this.renderObjectives();
            }
        }
    }

    exportData() {
        try {
            window.okrStorage.exportData();
            this.showNotification('Data exported successfully!', 'success');
        } catch (error) {
            console.error('Export error:', error);
            this.showNotification('Failed to export data', 'error');
        }
    }

    importData(file) {
        if (!file) return;
        
        window.okrStorage.importData(file)
            .then(importedData => {
                this.data = importedData;
                if (this.repairKeyResultIds()) {
                    this.saveData();
                }
                this.renderObjectives();
                this.showNotification('Data imported successfully!', 'success');
                
                // Clear the file input
                document.getElementById('import-file').value = '';
            })
            .catch(error => {
                console.error('Import error:', error);
                this.showNotification('Failed to import data: ' + error.message, 'error');
            });
    }

    printOKRs() {
        // Create a new window for printing
        const printWindow = window.open('', '_blank');
        
        // Generate printable HTML
        const printableHTML = this.generatePrintableHTML();
        
        printWindow.document.write(printableHTML);
        printWindow.document.close();
        
        // Wait for content to load, then print
        printWindow.onload = () => {
            printWindow.print();
            printWindow.close();
        };
    }

    generatePrintableHTML() {
        const objectives = this.getVisibleObjectives();
        const currentDate = new Date().toLocaleDateString();
        const totalObjectives = objectives.length;
        const totalKeyResults = objectives.reduce((total, obj) => total + obj.keyResults.length, 0);
        const completedKeyResults = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => kr.status === 'done').length, 0);
        const overallProgress = totalKeyResults > 0 ? Math.round((completedKeyResults / totalKeyResults) * 100) : 0;
        
        const objectivesHTML = objectives.map(objective => {
            const doneKeyResults = objective.keyResults.filter(kr => kr.status === 'done').length;
            const progressPercent = objective.keyResults.length > 0 ? 
                Math.round((doneKeyResults / objective.keyResults.length) * 100) : 0;
            
            const keyResultsHTML = objective.keyResults.map(kr => `
                <tr class="key-result-row ${kr.lastSeason ? 'last-season' : ''}">
                    <td class="key-result-title">${this.escapeHtml(kr.title)}</td>
                    <td class="key-result-status status-${kr.status}">${this.getStatusLabel(kr.status)}</td>
                    <td class="key-result-type">${kr.type || 'N/A'}</td>
                </tr>
            `).join('');
            
            return `
                <div class="print-objective">
                    <div class="objective-header">
                        <h2 class="objective-title">${this.escapeHtml(objective.title)}</h2>
                        <div class="objective-progress">${doneKeyResults}/${objective.keyResults.length} Key Results Complete (${progressPercent}%)</div>
                    </div>
                    <table class="key-results-table">
                        <thead>
                            <tr>
                                <th>Key Result</th>
                                <th>Status</th>
                                <th>Type</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${keyResultsHTML}
                        </tbody>
                    </table>
                </div>
            `;
        }).join('');
        
        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <title>OKR Report - ${currentDate}</title>
                <style>
                    * { margin: 0; padding: 0; box-sizing: border-box; }
                    body { 
                        font-family: Arial, sans-serif; 
                        font-size: 12px; 
                        line-height: 1.4;
                        color: #333;
                        background: white;
                    }
                    .print-container { 
                        max-width: 100%; 
                        margin: 0;
                        padding: 20px;
                    }
                    .print-header { 
                        text-align: center; 
                        margin-bottom: 30px; 
                        border-bottom: 2px solid #333;
                        padding-bottom: 15px;
                    }
                    .print-header h1 { 
                        font-size: 24px; 
                        margin-bottom: 8px;
                        color: #2c3e50;
                    }
                    .print-summary { 
                        display: flex; 
                        justify-content: space-around; 
                        margin: 20px 0;
                        padding: 15px;
                        background: #f8f9fa;
                        border: 1px solid #ddd;
                    }
                    .summary-item { 
                        text-align: center;
                    }
                    .summary-label { 
                        font-weight: bold;
                        display: block;
                        margin-bottom: 5px;
                    }
                    .summary-value { 
                        font-size: 16px;
                        color: #2c3e50;
                        font-weight: bold;
                    }
                    .print-objective { 
                        margin-bottom: 25px; 
                        page-break-inside: avoid;
                        border: 1px solid #ddd;
                        border-radius: 5px;
                    }
                    .objective-header { 
                        background: #3498db; 
                        color: white; 
                        padding: 12px 15px;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                    }
                    .objective-title { 
                        font-size: 16px; 
                        font-weight: bold;
                        margin: 0;
                    }
                    .objective-progress { 
                        font-size: 12px;
                        background: rgba(255,255,255,0.2);
                        padding: 4px 8px;
                        border-radius: 3px;
                    }
                    .key-results-table { 
                        width: 100%; 
                        border-collapse: collapse;
                        margin: 0;
                    }
                    .key-results-table th { 
                        background: #ecf0f1; 
                        padding: 10px 12px; 
                        text-align: left;
                        font-weight: bold;
                        border-bottom: 2px solid #bdc3c7;
                    }
                    .key-results-table td { 
                        padding: 10px 12px; 
                        border-bottom: 1px solid #ecf0f1;
                        vertical-align: top;
                    }
                    .key-result-title { 
                        width: 60%;
                    }
                    .key-result-row.last-season td {
                        background: #f3ede1;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                    }
                    .key-result-status { 
                        width: 25%;
                        text-align: center;
                        font-weight: bold;
                    }
                    .key-result-type { 
                        width: 15%;
                        text-align: center;
                    }
                    .status-done { color: #27ae60; }
                    .status-on-track { color: #3498db; }
                    .status-behind { color: #f39c12; }
                    .status-at-risk { color: #e74c3c; }
                    .status-not-started { color: #95a5a6; }
                    @media print {
                        body { font-size: 11px; }
                        .print-container { padding: 15px; }
                        .print-objective { 
                            margin-bottom: 20px;
                            page-break-inside: avoid;
                        }
                        .objective-header { padding: 10px 12px; }
                        .key-results-table th, .key-results-table td { 
                            padding: 8px 10px;
                        }
                    }
                </style>
            </head>
            <body>
                <div class="print-container">
                    <div class="print-header">
                        <h1>OKR Report</h1>
                        <div>Generated on ${currentDate}</div>
                    </div>
                    
                    <div class="print-summary">
                        <div class="summary-item">
                            <span class="summary-label">Total Objectives</span>
                            <span class="summary-value">${totalObjectives}</span>
                        </div>
                        <div class="summary-item">
                            <span class="summary-label">Total Key Results</span>
                            <span class="summary-value">${totalKeyResults}</span>
                        </div>
                        <div class="summary-item">
                            <span class="summary-label">Completed Key Results</span>
                            <span class="summary-value">${completedKeyResults}</span>
                        </div>
                        <div class="summary-item">
                            <span class="summary-label">Overall Progress</span>
                            <span class="summary-value">${overallProgress}%</span>
                        </div>
                    </div>
                    
                    ${objectivesHTML}
                </div>
            </body>
            </html>
        `;
    }

    getStatusLabel(status) {
        const statusLabels = {
            'not-started': 'Not Started',
            'on-track': 'On Track',
            'behind': 'Behind',
            'at-risk': 'At Risk',
            'done': 'Done'
        };
        return statusLabels[status] || status;
    }

    showNotification(message, type = 'info') {
        // Create notification element
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.textContent = message;
        
        document.body.appendChild(notification);
        
        // Remove notification after 4 seconds
        setTimeout(() => {
            notification.classList.add('is-leaving');
            setTimeout(() => {
                document.body.removeChild(notification);
            }, 300);
        }, 4000);
    }

    printForPowerPoint() {
        // Show condensed view in current page
        this.showCondensedView();
    }

    showCondensedView() {
        // Create or get the condensed view container
        let condensedContainer = document.getElementById('condensed-view');
        if (!condensedContainer) {
            condensedContainer = document.createElement('div');
            condensedContainer.id = 'condensed-view';
            condensedContainer.className = 'condensed-overlay';
            document.body.appendChild(condensedContainer);
        }

        // Generate the condensed HTML
        const condensedHTML = this.generateCondensedHTML();
        condensedContainer.innerHTML = condensedHTML;
        condensedContainer.style.display = 'flex';

        // Add close button functionality
        const closeBtn = condensedContainer.querySelector('.condensed-close');
        closeBtn.addEventListener('click', () => {
            condensedContainer.style.display = 'none';
        });

        // Close on escape key
        const handleEscape = (e) => {
            if (e.key === 'Escape') {
                condensedContainer.style.display = 'none';
                document.removeEventListener('keydown', handleEscape);
            }
        };
        document.addEventListener('keydown', handleEscape);
    }

    generateCondensedHTML() {
        const objectives = this.getVisibleObjectives();
        const currentDate = new Date().toLocaleDateString();
        const totalKeyResults = objectives.reduce((total, obj) => total + obj.keyResults.length, 0);
        const completedKeyResults = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => kr.status === 'done').length, 0);
        const committedKeyResults = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => kr.status === 'committed').length, 0);
        const startedKeyResults = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => kr.status !== 'not-started' && kr.status !== 'done' && kr.status !== 'committed').length, 0);
        const notStartedKeyResults = totalKeyResults - completedKeyResults - startedKeyResults - committedKeyResults;
        
        // Categorize by revenue type
        const revenueGenerating = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => ['DEL', 'EXT', 'EXT/DEL'].includes(kr.type)).length, 0);
        const investment = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => kr.type === 'INV').length, 0);

        // Split objectives into three columns with better balance - distribute evenly with remainder going to middle first
        const totalObjectives = objectives.length;
        let firstColSize, secondColSize, thirdColSize;
        
        if (totalObjectives % 3 === 0) {
            // Evenly divisible by 3
            firstColSize = secondColSize = thirdColSize = totalObjectives / 3;
        } else if (totalObjectives % 3 === 1) {
            // 1 extra: distribute as 2,3,2 (middle gets extra)
            const base = Math.floor(totalObjectives / 3);
            firstColSize = base;
            secondColSize = base + 1;
            thirdColSize = base;
        } else {
            // 2 extra: distribute as 2,3,3 (middle and right get extra)
            const base = Math.floor(totalObjectives / 3);
            firstColSize = base;
            secondColSize = base + 1;
            thirdColSize = base + 1;
        }
        
        const leftObjectives = objectives.slice(0, firstColSize);
        const middleObjectives = objectives.slice(firstColSize, firstColSize + secondColSize);
        const rightObjectives = objectives.slice(firstColSize + secondColSize);

        const generateObjectivesHTML = (objectives, startIndex = 0) => {
            return objectives.map((objective, index) => {
                const keyResultsHTML = objective.keyResults.map(kr => {
                    const statusIcon = this.getStatusIcon(kr.status);
                    const typeClass = this.getTypeClass(kr.type);
                    const statusClass = this.getStatusClass(kr.status);
                    
                    return `
                        <div class="condensed-kr ${statusClass} ${typeClass} ${kr.lastSeason ? 'last-season' : ''}">
                            <span class="condensed-kr-status ${this.getStatusClass(kr.status)}">${statusIcon}</span>
                            <span class="condensed-kr-title">${this.escapeHtml(kr.title)}</span>
                            ${kr.isNew ? '<span class="condensed-kr-star">★</span>' : ''}
                            <span class="condensed-kr-type condensed-type-${kr.type?.toLowerCase()?.replace('/', '-') || 'none'}">${kr.type || 'N/A'}</span>
                        </div>
                    `;
                }).join('');
                
                const doneCount = objective.keyResults.filter(kr => kr.status === 'done').length;
                const progressPercent = objective.keyResults.length > 0 ? 
                    Math.round((doneCount / objective.keyResults.length) * 100) : 0;

                return `
                    <div class="condensed-objective">
                        <div class="condensed-obj-header">
                            <span class="condensed-obj-number">${startIndex + index + 1}.</span>
                            <span class="condensed-obj-title">${this.escapeHtml(objective.title)}</span>
                            <span class="condensed-obj-progress">${doneCount}/${objective.keyResults.length} (${progressPercent}%)</span>
                        </div>
                        <div class="condensed-kr-list">
                            ${keyResultsHTML}
                        </div>
                    </div>
                `;
            }).join('');
        };

        const leftObjectivesHTML = generateObjectivesHTML(leftObjectives, 0);
        const middleObjectivesHTML = generateObjectivesHTML(middleObjectives, leftObjectives.length);
        const rightObjectivesHTML = generateObjectivesHTML(rightObjectives, leftObjectives.length + middleObjectives.length);

        return `
            <div class="condensed-content theme-light">
                <div class="condensed-header">
                    <div class="condensed-title"><span class="condensed-brand">CGI</span><h2>OKR Overview</h2><span class="condensed-filter ${this.seasonFilter === 'last' ? 'is-last' : ''}">${this.seasonFilter === 'last' ? 'Last season' : 'This season'}</span></div>
                    <button class="condensed-close">✕</button>
                </div>
                
                <div class="condensed-summary">
                    <span class="condensed-stat completed">✓ ${completedKeyResults}</span>
                    <span class="condensed-stat started">● ${startedKeyResults}</span>
                    <span class="condensed-stat committed">◉ ${committedKeyResults}</span>
                    <span class="condensed-stat not-started">○ ${notStartedKeyResults}</span>
                    <span class="condensed-stat revenue">$ ${revenueGenerating}</span>
                    <span class="condensed-stat investment">⬆ ${investment}</span>
                </div>
                
                <div class="condensed-objectives">
                    <div class="condensed-column">
                        ${leftObjectivesHTML}
                    </div>
                    <div class="condensed-column">
                        ${middleObjectivesHTML}
                    </div>
                    <div class="condensed-column">
                        ${rightObjectivesHTML}
                    </div>
                </div>
            </div>
            
        `;
    }

    generatePowerPointHTML() {
        const objectives = this.getVisibleObjectives();
        const currentDate = new Date().toLocaleDateString();
        const totalKeyResults = objectives.reduce((total, obj) => total + obj.keyResults.length, 0);
        const completedKeyResults = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => kr.status === 'done').length, 0);
        const committedKeyResults = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => kr.status === 'committed').length, 0);
        const startedKeyResults = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => ['on-track', 'behind', 'at-risk'].includes(kr.status)).length, 0);
        const notStartedKeyResults = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => kr.status === 'not-started').length, 0);
        
        // Categorize by revenue type
        const revenueGenerating = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => ['DEL', 'EXT', 'EXT/DEL'].includes(kr.type)).length, 0);
        const investment = objectives.reduce((total, obj) => 
            total + obj.keyResults.filter(kr => kr.type === 'INV').length, 0);
        
        const objectivesHTML = objectives.map(objective => {
            const keyResultsHTML = objective.keyResults.map(kr => {
                const statusIcon = this.getStatusIcon(kr.status);
                const typeClass = this.getTypeClass(kr.type);
                const statusClass = this.getStatusClass(kr.status);
                
                return `
                    <div class="ppt-kr-item ${statusClass} ${typeClass}">
                        <div class="ppt-kr-status ${this.getStatusClass(kr.status)}">${statusIcon}</div>
                        <div class="ppt-kr-title">${this.escapeHtml(kr.title)}</div>
                        <div class="ppt-kr-badges">
                            <span class="ppt-badge ppt-type-${kr.type?.toLowerCase()?.replace('/', '-') || 'none'}">${kr.type || 'N/A'}</span>
                        </div>
                    </div>
                `;
            }).join('');
            
            const doneCount = objective.keyResults.filter(kr => kr.status === 'done').length;
            const progressPercent = objective.keyResults.length > 0 ? 
                Math.round((doneCount / objective.keyResults.length) * 100) : 0;
            
            return `
                <div class="ppt-objective">
                    <div class="ppt-obj-header">
                        <h3 class="ppt-obj-title">${this.escapeHtml(objective.title)}</h3>
                        <div class="ppt-obj-progress">
                            <div class="ppt-progress-bar">
                                <div class="ppt-progress-fill" style="width: ${progressPercent}%"></div>
                            </div>
                            <span class="ppt-progress-text">${doneCount}/${objective.keyResults.length}</span>
                        </div>
                    </div>
                    <div class="ppt-kr-grid">
                        ${keyResultsHTML}
                    </div>
                </div>
            `;
        }).join('');
        
        return `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <title>OKR PowerPoint View - ${currentDate}</title>
                <style>
                    * { margin: 0; padding: 0; box-sizing: border-box; }
                    body { 
                        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; 
                        font-size: 11px;
                        line-height: 1.3;
                        color: #2c3e50;
                        background: white;
                        height: 100vh;
                        overflow: hidden;
                    }
                    .ppt-container { 
                        height: 100vh;
                        display: flex;
                        flex-direction: column;
                        padding: 15px;
                    }
                    .ppt-header { 
                        text-align: center; 
                        margin-bottom: 15px;
                        border-bottom: 3px solid #3498db;
                        padding-bottom: 10px;
                    }
                    .ppt-header h1 { 
                        font-size: 20px; 
                        color: #2c3e50;
                        margin-bottom: 5px;
                    }
                    .ppt-date { 
                        font-size: 10px;
                        color: #7f8c8d;
                    }
                    .ppt-summary { 
                        display: flex; 
                        justify-content: center;
                        gap: 20px;
                        margin-bottom: 15px;
                        padding: 10px;
                        background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%);
                        border-radius: 8px;
                        flex-wrap: wrap;
                    }
                    .ppt-summary-item { 
                        text-align: center;
                        min-width: 100px;
                    }
                    .ppt-summary-label { 
                        font-size: 9px;
                        font-weight: bold;
                        text-transform: uppercase;
                        color: #6c757d;
                        display: block;
                        margin-bottom: 3px;
                        letter-spacing: 0.5px;
                    }
                    .ppt-summary-value { 
                        font-size: 16px;
                        font-weight: bold;
                        color: #2c3e50;
                    }
                    .ppt-summary-value.revenue { color: #27ae60; }
                    .ppt-summary-value.investment { color: #8e44ad; }
                    .ppt-summary-value.completed { color: #27ae60; }
                    .ppt-summary-value.started { color: #f39c12; }
                    .ppt-summary-value.not-started { color: #95a5a6; }
                    .ppt-objectives { 
                        flex: 1;
                        display: grid;
                        grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
                        gap: 15px;
                        overflow-y: auto;
                    }
                    .ppt-objective { 
                        border: 2px solid #ecf0f1;
                        border-radius: 8px;
                        background: white;
                        height: fit-content;
                    }
                    .ppt-obj-header { 
                        background: linear-gradient(135deg, #3498db 0%, #2980b9 100%);
                        color: white; 
                        padding: 8px 12px;
                        border-radius: 6px 6px 0 0;
                        display: flex;
                        justify-content: space-between;
                        align-items: center;
                    }
                    .ppt-obj-title { 
                        font-size: 12px; 
                        font-weight: bold;
                        margin: 0;
                        flex: 1;
                    }
                    .ppt-obj-progress {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                    }
                    .ppt-progress-bar {
                        width: 60px;
                        height: 6px;
                        background: rgba(255,255,255,0.3);
                        border-radius: 3px;
                        overflow: hidden;
                    }
                    .ppt-progress-fill {
                        height: 100%;
                        background: #2ecc71;
                        transition: width 0.3s ease;
                    }
                    .ppt-progress-text {
                        font-size: 10px;
                        font-weight: bold;
                    }
                    .ppt-kr-grid { 
                        padding: 10px;
                        display: flex;
                        flex-direction: column;
                        gap: 6px;
                    }
                    .ppt-kr-item { 
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        padding: 6px 8px;
                        border-radius: 4px;
                        border-left: 4px solid #ecf0f1;
                        min-height: 32px;
                    }
                    .ppt-kr-item.revenue { border-left-color: #27ae60; background: #f8fff9; }
                    .ppt-kr-item.investment { border-left-color: #8e44ad; background: #faf8ff; }
                    .ppt-kr-item.status-done { background: #f0fff4; }
                    .ppt-kr-item.status-on-track { background: #f0f8ff; }
                    .ppt-kr-item.status-behind { background: #fffbf0; }
                    .ppt-kr-item.status-at-risk { background: #fff5f5; }
                    .ppt-kr-item.status-not-started { background: #f8f9fa; }
                    .ppt-kr-status { 
                        width: 20px;
                        height: 20px;
                        border-radius: 50%;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                        font-size: 12px;
                        font-weight: bold;
                        flex-shrink: 0;
                    }
                    .ppt-kr-status.status-done { background: #27ae60; color: white; }
                    .ppt-kr-status.status-started { background: #f39c12; color: white; }
                    .ppt-kr-status.status-not-started { background: #95a5a6; color: white; }
                    .ppt-kr-title { 
                        flex: 1;
                        font-size: 10px;
                        line-height: 1.3;
                    }
                    .ppt-kr-badges {
                        display: flex;
                        gap: 4px;
                        flex-shrink: 0;
                    }
                    .ppt-badge {
                        font-size: 8px;
                        padding: 2px 6px;
                        border-radius: 10px;
                        font-weight: bold;
                        text-transform: uppercase;
                        letter-spacing: 0.5px;
                    }
                    .ppt-type-del { background: #27ae60; color: white; }
                    .ppt-type-ext { background: #3498db; color: white; }
                    .ppt-type-inv { background: #8e44ad; color: white; }
                    .ppt-type-ext-del { background: #16a085; color: white; }
                    .ppt-type-none { background: #95a5a6; color: white; }
                    @media print {
                        body { font-size: 10px; }
                        .ppt-container { height: auto; }
                        .ppt-objectives { 
                            display: grid;
                            grid-template-columns: repeat(2, 1fr);
                            gap: 10px;
                        }
                        .ppt-kr-item { min-height: 28px; padding: 4px 6px; }
                        .ppt-obj-header { padding: 6px 10px; }
                    }
                </style>
            </head>
            <body>
                <div class="ppt-container">
                    <div class="ppt-header">
                        <h1>OKR Status Overview</h1>
                        <div class="ppt-date">${currentDate}</div>
                    </div>
                    
                    <div class="ppt-summary">
                        <div class="ppt-summary-item">
                            <span class="ppt-summary-label">Completed</span>
                            <span class="ppt-summary-value completed">${completedKeyResults}</span>
                        </div>
                        <div class="ppt-summary-item">
                            <span class="ppt-summary-label">In Progress</span>
                            <span class="ppt-summary-value started">${startedKeyResults}</span>
                        </div>
                        <div class="ppt-summary-item">
                            <span class="ppt-summary-label">Not Started</span>
                            <span class="ppt-summary-value not-started">${notStartedKeyResults}</span>
                        </div>
                        <div class="ppt-summary-item">
                            <span class="ppt-summary-label">Revenue</span>
                            <span class="ppt-summary-value revenue">${revenueGenerating}</span>
                        </div>
                        <div class="ppt-summary-item">
                            <span class="ppt-summary-label">Investment</span>
                            <span class="ppt-summary-value investment">${investment}</span>
                        </div>
                    </div>
                    
                    <div class="ppt-objectives">
                        ${objectivesHTML}
                    </div>
                </div>
            </body>
            </html>
        `;
    }

    getStatusIcon(status) {
        switch (status) {
            case 'done': return '✓';
            case 'committed': return '◉';
            case 'not-started': return '○';
            default: return '●'; // on-track, behind, at-risk
        }
    }

    getStatusClass(status) {
        if (status === 'done') return 'status-done';
        if (status === 'committed') return 'status-committed';
        if (status === 'not-started') return 'status-not-started';
        return 'status-started'; // on-track, behind, at-risk
    }

    getTypeClass(type) {
        if (['DEL', 'EXT', 'EXT/DEL'].includes(type)) return 'revenue';
        if (type === 'INV') return 'investment';
        return 'other';
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.okrApp = new OKRApp();
});