/**
 * Storage utility for handling large files between pages
 * Uses sessionStorage for small files and IndexedDB for large files
 */

class FlipBookStorage {
    constructor() {
        this.dbName = 'FlipBookDB';
        this.version = 1;
        this.storeName = 'files';
        this.maxSessionSize = 2 * 1024 * 1024; // 2MB limit for sessionStorage
        this.db = null;
    }

    // Initialize IndexedDB
    async init() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.version);
            
            request.onerror = () => reject(request.error);
            
            request.onsuccess = () => {
                this.db = request.result;
                resolve();
            };
            
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                if (!db.objectStoreNames.contains(this.storeName)) {
                    db.createObjectStore(this.storeName, { keyPath: 'id' });
                }
            };
        });
    }

    // Convert File to ArrayBuffer
    async fileToArrayBuffer(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsArrayBuffer(file);
        });
    }

    // Store file data (automatically chooses storage method based on size)
    async storeFile(fileId, fileData, metadata) {
        try {
            const arrayBuffer = await this.fileToArrayBuffer(fileData.file);
            const fileInfo = {
                id: fileId,
                name: fileData.name,
                size: fileData.size,
                type: fileData.type,
                arrayBuffer: arrayBuffer,
                metadata: metadata
            };

            if (arrayBuffer.byteLength <= this.maxSessionSize) {
                // Store small files in sessionStorage as base64
                const base64 = this.arrayBufferToBase64(arrayBuffer);
                const sessionData = {
                    id: fileId,
                    name: fileData.name,
                    size: fileData.size,
                    type: fileData.type,
                    data: base64,
                    storage: 'session',
                    metadata: metadata
                };
                sessionStorage.setItem(`flipbook_file_${fileId}`, JSON.stringify(sessionData));
                console.log(`Stored file ${fileId} in sessionStorage (${arrayBuffer.byteLength} bytes)`);
            } else {
                // Store large files in IndexedDB
                if (!this.db) await this.init();
                
                const transaction = this.db.transaction([this.storeName], 'readwrite');
                const store = transaction.objectStore(this.storeName);
                
                await new Promise((resolve, reject) => {
                    const request = store.put({
                        id: fileId,
                        name: fileData.name,
                        size: fileData.size,
                        type: fileData.type,
                        arrayBuffer: arrayBuffer,
                        metadata: metadata
                    });
                    request.onsuccess = () => resolve();
                    request.onerror = () => reject(request.error);
                });

                // Store reference in sessionStorage
                const sessionData = {
                    id: fileId,
                    name: fileData.name,
                    size: fileData.size,
                    type: fileData.type,
                    storage: 'indexeddb',
                    metadata: metadata
                };
                sessionStorage.setItem(`flipbook_file_${fileId}`, JSON.stringify(sessionData));
                console.log(`Stored file ${fileId} in IndexedDB (${arrayBuffer.byteLength} bytes)`);
            }

            return fileId;
        } catch (error) {
            console.error(`Error storing file ${fileId}:`, error);
            throw error;
        }
    }

    // Retrieve file data (returns ArrayBuffer)
    async getFile(fileId) {
        try {
            const sessionData = sessionStorage.getItem(`flipbook_file_${fileId}`);
            if (!sessionData) {
                throw new Error(`File ${fileId} not found`);
            }

            const fileInfo = JSON.parse(sessionData);
            
            if (fileInfo.storage === 'session') {
                // Retrieve from sessionStorage and return ArrayBuffer
                return this.base64ToArrayBuffer(fileInfo.data);
            } else {
                // Retrieve from IndexedDB and return ArrayBuffer
                if (!this.db) await this.init();
                
                const transaction = this.db.transaction([this.storeName], 'readonly');
                const store = transaction.objectStore(this.storeName);
                
                return new Promise((resolve, reject) => {
                    const request = store.get(fileId);
                    request.onsuccess = () => {
                        if (request.result && request.result.arrayBuffer) {
                            resolve(request.result.arrayBuffer);
                        } else {
                            reject(new Error(`File ${fileId} not found in IndexedDB`));
                        }
                    };
                    request.onerror = () => reject(request.error);
                });
            }
        } catch (error) {
            console.error(`Error retrieving file ${fileId}:`, error);
            throw error;
        }
    }
    
    // Get file metadata without the ArrayBuffer data
    async getFileMetadata(fileId) {
        try {
            const sessionData = sessionStorage.getItem(`flipbook_file_${fileId}`);
            if (!sessionData) {
                throw new Error(`File ${fileId} not found`);
            }

            const fileInfo = JSON.parse(sessionData);
            return {
                id: fileId,
                name: fileInfo.name,
                size: fileInfo.size,
                type: fileInfo.type,
                storage: fileInfo.storage,
                metadata: fileInfo.metadata
            };
        } catch (error) {
            console.error(`Error retrieving file metadata ${fileId}:`, error);
            throw error;
        }
    }

    // Clean up stored files
    async cleanup(fileIds) {
        try {
            // Clean sessionStorage
            for (const fileId of fileIds) {
                sessionStorage.removeItem(`flipbook_file_${fileId}`);
            }

            // Clean IndexedDB
            if (this.db) {
                const transaction = this.db.transaction([this.storeName], 'readwrite');
                const store = transaction.objectStore(this.storeName);
                
                for (const fileId of fileIds) {
                    store.delete(fileId);
                }
            }
            
            console.log('Cleaned up stored files:', fileIds);
        } catch (error) {
            console.error('Error cleaning up files:', error);
        }
    }

    // Store flipbook metadata
    storeFlipbookData(data) {
        try {
            sessionStorage.setItem('flipbookMetadata', JSON.stringify(data));
        } catch (error) {
            console.error('Error storing flipbook metadata:', error);
            throw error;
        }
    }

    // Retrieve flipbook metadata
    getFlipbookData() {
        try {
            const data = sessionStorage.getItem('flipbookMetadata');
            return data ? JSON.parse(data) : null;
        } catch (error) {
            console.error('Error retrieving flipbook metadata:', error);
            return null;
        }
    }

    // Utility functions for base64 conversion
    arrayBufferToBase64(buffer) {
        let binary = '';
        const bytes = new Uint8Array(buffer);
        for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
        }
        return btoa(binary);
    }

    base64ToArrayBuffer(base64) {
        const binaryString = atob(base64);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
        }
        return bytes.buffer;
    }

    // Generate unique file ID
    generateFileId() {
        return 'file_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    // Check if IndexedDB is supported
    isIndexedDBSupported() {
        return 'indexedDB' in window;
    }
}

// Global instance
window.flipbookStorage = new FlipBookStorage();
