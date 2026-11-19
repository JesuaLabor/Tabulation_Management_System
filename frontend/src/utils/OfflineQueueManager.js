// Offline Queue Manager for Judge Scoring
// Handles local storage of scores when network is unavailable

class OfflineQueueManager {
    constructor() {
        this.QUEUE_KEY = 'judge_offline_queue';
        this.SYNC_STATUS_KEY = 'judge_sync_status';
        this.isOnline = navigator.onLine;
        this.syncInProgress = false;

        // Listen for online/offline events
        window.addEventListener('online', () => this.handleOnline());
        window.addEventListener('offline', () => this.handleOffline());
    }

    // Check if browser is online
    isNetworkAvailable() {
        return navigator.onLine;
    }

    // Get pending queue
    getQueue() {
        try {
            const queue = localStorage.getItem(this.QUEUE_KEY);
            return queue ? JSON.parse(queue) : [];
        } catch (error) {
            console.error('Error reading offline queue:', error);
            return [];
        }
    }

    // Add score to offline queue
    addToQueue(scoreData) {
        try {
            const queue = this.getQueue();
            const timestamp = new Date().toISOString();

            // Add metadata
            const queueItem = {
                id: `offline_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                data: scoreData,
                timestamp,
                attempts: 0,
                status: 'pending'
            };

            queue.push(queueItem);
            localStorage.setItem(this.QUEUE_KEY, JSON.stringify(queue));

            // Update sync status
            this.updateSyncStatus();

            return queueItem.id;
        } catch (error) {
            console.error('Error adding to offline queue:', error);
            throw new Error('Failed to save score locally');
        }
    }

    // Remove item from queue
    removeFromQueue(itemId) {
        try {
            const queue = this.getQueue();
            const filtered = queue.filter(item => item.id !== itemId);
            localStorage.setItem(this.QUEUE_KEY, JSON.stringify(filtered));
            this.updateSyncStatus();
        } catch (error) {
            console.error('Error removing from queue:', error);
        }
    }

    // Mark item as failed
    markAsFailed(itemId, error) {
        try {
            const queue = this.getQueue();
            const item = queue.find(i => i.id === itemId);
            if (item) {
                item.attempts += 1;
                item.status = 'failed';
                item.lastError = error;
                item.lastAttempt = new Date().toISOString();
                localStorage.setItem(this.QUEUE_KEY, JSON.stringify(queue));
                this.updateSyncStatus();
            }
        } catch (error) {
            console.error('Error marking item as failed:', error);
        }
    }

    // Update sync status in localStorage
    updateSyncStatus() {
        const queue = this.getQueue();
        const status = {
            pendingCount: queue.filter(i => i.status === 'pending').length,
            failedCount: queue.filter(i => i.status === 'failed').length,
            totalCount: queue.length,
            lastUpdated: new Date().toISOString(),
            isOnline: this.isOnline
        };
        localStorage.setItem(this.SYNC_STATUS_KEY, JSON.stringify(status));

        // Dispatch custom event for UI updates
        window.dispatchEvent(new CustomEvent('offlineQueueUpdated', { detail: status }));
    }

    // Get sync status
    getSyncStatus() {
        try {
            const status = localStorage.getItem(this.SYNC_STATUS_KEY);
            return status ? JSON.parse(status) : { pendingCount: 0, failedCount: 0, totalCount: 0 };
        } catch (error) {
            return { pendingCount: 0, failedCount: 0, totalCount: 0 };
        }
    }

    // Handle online event. The page that owns the queue uploads it (it has the API calls and the
    // judge's key); this only records the state.
    handleOnline() {
        console.log('Network connection restored');
        this.isOnline = true;
        this.updateSyncStatus();
    }

    // Handle offline event
    handleOffline() {
        console.log('Network connection lost');
        this.isOnline = false;
        this.updateSyncStatus();
    }

    // Sync all pending items
    async syncQueue(apiFunction) {
        // Without an upload function nothing can be sent, so nothing may leave the queue.
        if (typeof apiFunction !== 'function') {
            return { success: false, synced: 0, failed: 0, message: 'No upload function' };
        }

        if (this.syncInProgress) {
            console.log('Sync already in progress');
            return { success: false, message: 'Sync in progress' };
        }

        if (!this.isNetworkAvailable()) {
            console.log('Cannot sync: offline');
            return { success: false, message: 'No network connection' };
        }

        this.syncInProgress = true;
        const queue = this.getQueue();
        const pendingItems = queue.filter(item => item.status === 'pending' || item.status === 'failed');

        if (pendingItems.length === 0) {
            this.syncInProgress = false;
            return { success: true, synced: 0, failed: 0 };
        }

        let synced = 0;
        let failed = 0;

        for (const item of pendingItems) {
            try {
                await apiFunction(item.data);

                // Success - remove from queue
                this.removeFromQueue(item.id);
                synced++;
            } catch (error) {
                console.error(`Failed to sync item ${item.id}:`, error);
                this.markAsFailed(item.id, error.message);
                failed++;
            }
        }

        this.syncInProgress = false;
        this.updateSyncStatus();

        return { success: true, synced, failed, total: pendingItems.length };
    }

    // Clear all queue items (use with caution)
    clearQueue() {
        localStorage.removeItem(this.QUEUE_KEY);
        this.updateSyncStatus();
    }

    // Get queue size
    getQueueSize() {
        return this.getQueue().length;
    }
}

export default OfflineQueueManager;
