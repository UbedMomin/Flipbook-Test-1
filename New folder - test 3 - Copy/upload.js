$(document).ready(function() {
    let uploadedFiles = {
        frontCover: null,
        content: [],
        backCover: null,
        contentType: 'images' // 'images' or 'pdf'
    };
    
    // Store file IDs for cleanup
    let storedFileIds = [];
    
    // Initialize storage
    async function initStorage() {
        try {
            if (window.flipbookStorage.isIndexedDBSupported()) {
                await window.flipbookStorage.init();
                console.log('Storage initialized successfully');
            } else {
                console.warn('IndexedDB not supported, using sessionStorage only');
            }
        } catch (error) {
            console.error('Failed to initialize storage:', error);
        }
    }
    
    // Initialize storage on page load
    initStorage();

    // Tab switching functionality
    $('.tab-btn').on('click', function() {
        const tabName = $(this).data('tab');
        $('.tab-btn').removeClass('active');
        $(this).addClass('active');
        $('.tab-content').removeClass('active');
        $(`#${tabName}-tab`).addClass('active');
        uploadedFiles.contentType = tabName;
        updateStatus();
    });

    // File input click handlers
    $('.browse-btn').on('click', function(e) {
        e.preventDefault();
        $(this).siblings('.file-input').click();
    });

    // Drag and drop functionality
    $('.drop-zone').on({
        'dragover': function(e) {
            e.preventDefault();
            $(this).addClass('drag-over');
        },
        'dragleave': function(e) {
            e.preventDefault();
            $(this).removeClass('drag-over');
        },
        'drop': function(e) {
            e.preventDefault();
            $(this).removeClass('drag-over');
            const files = e.originalEvent.dataTransfer.files;
            const type = $(this).data('type');
            handleFiles(files, type);
        }
    });

    // File input change handlers
    $('#front-cover-input').on('change', function() {
        handleFiles(this.files, 'front');
    });

    $('#content-images-input').on('change', function() {
        handleFiles(this.files, 'content');
    });

    $('#content-pdf-input').on('change', function() {
        handleFiles(this.files, 'pdf');
    });

    $('#back-cover-input').on('change', function() {
        handleFiles(this.files, 'back');
    });

    // Handle files function
    function handleFiles(files, type) {
        if (!files.length) return;

        switch (type) {
            case 'front':
                handleSingleImage(files[0], 'frontCover', '#front-cover-zone');
                break;
            case 'back':
                handleSingleImage(files[0], 'backCover', '#back-cover-zone');
                break;
            case 'content':
                handleMultipleImages(files);
                break;
            case 'pdf':
                handlePDF(files[0]);
                break;
        }
    }

    // Handle single image (front/back cover)
    async function handleSingleImage(file, key, zoneSelector) {
        if (!file.type.startsWith('image/')) {
            showError('Please select a valid image file');
            return;
        }

        if (file.size > 10 * 1024 * 1024) { // 10MB limit
            showError('File size must be less than 10MB');
            return;
        }

        try {
            // Create Blob URL for preview only
            const blobUrl = URL.createObjectURL(file);
            
            // Generate unique file ID and store file
            const fileId = window.flipbookStorage.generateFileId();
            
            const fileData = {
                file: file,
                name: file.name,
                size: file.size,
                type: file.type
            };
            
            // Store file in appropriate storage
            await window.flipbookStorage.storeFile(fileId, fileData, { type: 'cover' });
            storedFileIds.push(fileId);
            
            uploadedFiles[key] = {
                fileId: fileId,
                name: file.name,
                size: file.size,
                type: file.type,
                previewUrl: blobUrl // Only for preview
            };

            const $zone = $(zoneSelector);
            const $dropContent = $zone.find('.drop-content');
            const $previewContainer = $zone.find('.preview-container');
            const $previewImage = $previewContainer.find('.preview-image');

            $previewImage.attr('src', blobUrl);
            $dropContent.hide();
            $previewContainer.show();
            $zone.addClass('has-files');

            updateStatus();
            
        } catch (error) {
            console.error('Error handling image file:', error);
            showError('Failed to process image file. Please try again.');
        }
    }

    // Handle multiple images
    async function handleMultipleImages(files) {
        const validFiles = Array.from(files).filter(file => {
            if (!file.type.startsWith('image/')) {
                showError(`${file.name} is not a valid image file`);
                return false;
            }
            if (file.size > 10 * 1024 * 1024) {
                showError(`${file.name} is larger than 10MB`);
                return false;
            }
            return true;
        });

        if (!validFiles.length) return;

        // Clear existing content images
        uploadedFiles.content = [];
        const $previewGrid = $('#content-preview-grid');
        $previewGrid.empty();

        try {
            const processedFiles = [];
            
            for (let i = 0; i < validFiles.length; i++) {
                const file = validFiles[i];
                
                // Create Blob URL for preview
                const blobUrl = URL.createObjectURL(file);
                
                // Generate unique file ID and store file
                const fileId = window.flipbookStorage.generateFileId();
                
                const fileData = {
                    file: file,
                    name: file.name,
                    size: file.size,
                    type: file.type
                };
                
                // Store file in appropriate storage
                await window.flipbookStorage.storeFile(fileId, fileData, { type: 'content', index: i });
                storedFileIds.push(fileId);
                
                const processedFile = {
                    fileId: fileId,
                    name: file.name,
                    size: file.size,
                    type: file.type,
                    previewUrl: blobUrl // Only for preview
                };
                
                processedFiles.push(processedFile);
                
                // Create preview item
                const $previewItem = $(`
                    <div class="preview-item" data-index="${i}">
                        <img src="${blobUrl}" alt="${file.name}">
                        <button class="remove-btn" onclick="removeContentImage(${i})">
                            <i class="fas fa-times"></i>
                        </button>
                    </div>
                `);

                $previewGrid.append($previewItem);
            }
            
            uploadedFiles.content = processedFiles;
            
            if (validFiles.length > 0) {
                $('#content-images-zone .drop-content').hide();
                $('#content-images-zone').addClass('has-files');
                updateStatus();
            }
            
        } catch (error) {
            console.error('Error handling multiple images:', error);
            showError('Failed to process some image files. Please try again.');
        }
    }

    // Handle PDF
    async function handlePDF(file) {
        if (file.type !== 'application/pdf') {
            showError('Please select a valid PDF file');
            return;
        }

        if (file.size > 50 * 1024 * 1024) { // 50MB limit
            showError('PDF file size must be less than 50MB');
            return;
        }

        try {
            // Generate unique file ID and store file
            const fileId = window.flipbookStorage.generateFileId();
            
            const fileData = {
                file: file,
                name: file.name,
                size: file.size,
                type: file.type
            };
            
            // Store file in appropriate storage
            await window.flipbookStorage.storeFile(fileId, fileData, { type: 'pdf' });
            storedFileIds.push(fileId);
            
            uploadedFiles.content = [{
                fileId: fileId,
                name: file.name,
                type: 'pdf',
                size: file.size
            }];

            const $zone = $('#content-pdf-zone');
            const $dropContent = $zone.find('.drop-content');
            const $previewContainer = $zone.find('.preview-container');
            const $pdfName = $previewContainer.find('.pdf-name');

            $pdfName.text(file.name);
            $dropContent.hide();
            $previewContainer.show();
            $zone.addClass('has-files');

            updateStatus();
            
        } catch (error) {
            console.error('Error handling PDF file:', error);
            showError('Failed to process PDF file. Please try again.');
        }
    }

    // Remove content image
    window.removeContentImage = function(index) {
        uploadedFiles.content.splice(index, 1);
        const $previewGrid = $('#content-preview-grid');
        $previewGrid.find(`[data-index="${index}"]`).remove();

        // Re-index remaining items
        $previewGrid.find('.preview-item').each(function(i) {
            $(this).attr('data-index', i);
            $(this).find('.remove-btn').attr('onclick', `removeContentImage(${i})`);
        });

        if (uploadedFiles.content.length === 0) {
            $('#content-images-zone .drop-content').show();
            $('#content-images-zone').removeClass('has-files');
        }

        updateStatus();
    };

    // Remove/change button handlers
    $(document).on('click', '.remove-btn', function(e) {
        e.stopPropagation();
        const $zone = $(this).closest('.drop-zone');
        const type = $zone.data('type');

        if (type === 'front') {
            uploadedFiles.frontCover = null;
            resetZone('#front-cover-zone');
        } else if (type === 'back') {
            uploadedFiles.backCover = null;
            resetZone('#back-cover-zone');
        } else if (type === 'pdf') {
            uploadedFiles.content = [];
            resetZone('#content-pdf-zone');
        }

        updateStatus();
    });

    $(document).on('click', '.change-btn', function(e) {
        e.stopPropagation();
        const $zone = $(this).closest('.drop-zone');
        const type = $zone.data('type');

        if (type === 'front') {
            $('#front-cover-input').click();
        } else if (type === 'back') {
            $('#back-cover-input').click();
        } else if (type === 'pdf') {
            $('#content-pdf-input').click();
        }
    });

    // Reset zone
    function resetZone(selector) {
        const $zone = $(selector);
        $zone.find('.drop-content').show();
        $zone.find('.preview-container').hide();
        $zone.removeClass('has-files');
    }

    // Update status
    function updateStatus() {
        // Front cover status
        const $frontStatus = $('#front-status');
        if (uploadedFiles.frontCover) {
            $frontStatus.text('✓ Uploaded').removeClass('not-uploaded').addClass('uploaded');
        } else {
            $frontStatus.text('Not uploaded').removeClass('uploaded').addClass('not-uploaded');
        }

        // Content status
        const $contentStatus = $('#content-status');
        if (uploadedFiles.content.length > 0) {
            const count = uploadedFiles.content.length;
            const type = uploadedFiles.contentType === 'pdf' ? 'PDF' : 'images';
            $contentStatus.text(`✓ ${count} ${type} uploaded`).removeClass('not-uploaded').addClass('uploaded');
        } else {
            $contentStatus.text('Not uploaded').removeClass('uploaded').addClass('not-uploaded');
        }

        // Back cover status
        const $backStatus = $('#back-status');
        if (uploadedFiles.backCover) {
            $backStatus.text('✓ Uploaded').removeClass('not-uploaded').addClass('uploaded');
        } else {
            $backStatus.text('Not uploaded').removeClass('uploaded').addClass('not-uploaded');
        }

        // Enable/disable create button
        const hasRequiredFiles = uploadedFiles.content.length > 0;
        $('#create-flipbook').prop('disabled', !hasRequiredFiles);
    }

    // Clear all functionality
    $('#clear-all').on('click', function() {
        if (confirm('Are you sure you want to clear all uploaded files?')) {
            uploadedFiles = {
                frontCover: null,
                content: [],
                backCover: null,
                contentType: 'images'
            };

            // Reset all zones
            resetZone('#front-cover-zone');
            resetZone('#back-cover-zone');
            resetZone('#content-images-zone');
            resetZone('#content-pdf-zone');

            // Clear preview grid
            $('#content-preview-grid').empty();

            // Reset file inputs
            $('.file-input').val('');

            updateStatus();
        }
    });

    // Create flipbook functionality
    $('#create-flipbook').on('click', async function() {
        if (uploadedFiles.content.length === 0) {
            showError('Please upload at least some content to create a flipbook');
            return;
        }

        try {
            // Show loading message
            $(this).prop('disabled', true).html('<i class="fas fa-spinner fa-spin"></i> Creating FlipBook...');
            
            // Create lightweight data structure for storage using file IDs
            const flipbookMetadata = {
                contentType: uploadedFiles.contentType,
                frontCover: uploadedFiles.frontCover ? {
                    fileId: uploadedFiles.frontCover.fileId,
                    name: uploadedFiles.frontCover.name,
                    size: uploadedFiles.frontCover.size,
                    type: uploadedFiles.frontCover.type
                } : null,
                content: uploadedFiles.content.map(item => ({
                    fileId: item.fileId,
                    name: item.name,
                    size: item.size,
                    type: item.type
                })),
                backCover: uploadedFiles.backCover ? {
                    fileId: uploadedFiles.backCover.fileId,
                    name: uploadedFiles.backCover.name,
                    size: uploadedFiles.backCover.size,
                    type: uploadedFiles.backCover.type
                } : null
            };

            // Store flipbook metadata using the storage utility
            window.flipbookStorage.storeFlipbookData(flipbookMetadata);
            
            console.log('Flipbook data prepared:', flipbookMetadata);

            // Navigate to viewer
            window.location.href = 'viewer.html';
            
        } catch (error) {
            console.error('Error preparing flipbook data:', error);
            showError('Failed to prepare flipbook data. Please try again.');
            $(this).prop('disabled', false).html('<i class="fas fa-magic"></i> Create FlipBook');
        }
    });

    // Error display function
    function showError(message) {
        // Create a simple toast notification
        const $toast = $(`
            <div class="error-toast" style="
                position: fixed;
                top: 20px;
                right: 20px;
                background: var(--error-color);
                color: white;
                padding: 1rem 2rem;
                border-radius: 8px;
                box-shadow: var(--shadow);
                z-index: 1000;
                animation: slideIn 0.3s ease;
            ">
                <i class="fas fa-exclamation-triangle"></i> ${message}
            </div>
        `);

        $('body').append($toast);

        setTimeout(() => {
            $toast.fadeOut(() => $toast.remove());
        }, 4000);
    }

    // Add CSS animation
    $('<style>')
        .text(`
            @keyframes slideIn {
                from { transform: translateX(100%); opacity: 0; }
                to { transform: translateX(0); opacity: 1; }
            }
        `)
        .appendTo('head');

    // Initialize status
    updateStatus();
});
