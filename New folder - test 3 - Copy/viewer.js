$(document).ready(function() {
    let flipbookData = null;
    let totalPages = 0;
    let currentPageIndex = 1;
    let loadedFileData = {};
    let pageCache = {};
    let isAnimating = false;
    let touchStartX = 0;
    let touchStartY = 0;

    // Initialize
    init();

    async function init() {
        $('#loading-overlay').show();

        try {
            if (window.flipbookStorage.isIndexedDBSupported()) {
                await window.flipbookStorage.init();
                console.log('Viewer storage initialized successfully');
            }

            flipbookData = window.flipbookStorage.getFlipbookData();
            
            if (!flipbookData) {
                throw new Error('No flipbook data found');
            }

            console.log('Flipbook metadata loaded:', flipbookData);
            await createFlipbook();
            
        } catch (error) {
            console.error('Error initializing viewer:', error);
            alert('Error loading flipbook data. Redirecting to upload page.');
            window.location.href = 'index.html';
        }
    }

    async function createFlipbook() {
        const $flipbook = $('#flipbook');
        $flipbook.empty();

        const pages = [];

        try {
            console.log('Creating flipbook with data:', flipbookData);
            
            // Add front cover if exists
            if (flipbookData.frontCover) {
                const frontCover = await createCoverPage(flipbookData.frontCover, 'front');
                pages.push(frontCover);
            } else {
                pages.push(createDefaultCoverPage('front'));
            }

            // Add content pages
            if (flipbookData.contentType === 'pdf' && flipbookData.content.length > 0) {
                console.log('Processing PDF content:', flipbookData.content[0]);
                showNotification('Processing PDF pages...', 'info');
                
                const pdfPages = await processPDF(flipbookData.content[0]);
                if (pdfPages.length === 0) {
                    throw new Error('No pages could be extracted from PDF');
                }
                pages.push(...pdfPages);
                console.log(`Successfully processed ${pdfPages.length} PDF pages`);
            } else if (flipbookData.contentType === 'images') {
                console.log('Processing image content:', flipbookData.content.length, 'images');
                
                for (let index = 0; index < flipbookData.content.length; index++) {
                    const imageData = flipbookData.content[index];
                    const imagePage = await createImagePage(imageData, index);
                    pages.push(imagePage);
                }
            } else {
                console.warn('No valid content found');
                pages.push($(`
                    <div class="page">
                        <div class="blank-page-content">
                            <i class="fas fa-info-circle blank-page-icon"></i>
                            <p class="blank-page-text">No content was uploaded</p>
                        </div>
                    </div>
                `));
            }

            // Add back cover if exists
            if (flipbookData.backCover) {
                const backCover = await createCoverPage(flipbookData.backCover, 'back');
                pages.push(backCover);
            } else {
                pages.push(createDefaultCoverPage('back'));
            }

            // Ensure even number of pages for proper book layout
            if (pages.length % 2 !== 0) {
                pages.push(createBlankPage());
            }

            // Add pages to flipbook
            pages.forEach((page, index) => {
                $flipbook.append(page);
            });

            totalPages = pages.length;
            $('#total-pages').text(totalPages);

            // Initialize Turn.js with optimized smooth settings
            $flipbook.turn({
                width: 1200,
                height: 800,
                autoCenter: true,
                display: 'double',
                acceleration: true,
                gradients: true,
                elevation: 50,
                duration: 800, // Smooth but not too slow
                when: {
                    turning: function(event, page, view) {
                        if (!isAnimating) {
                            isAnimating = true;
                            currentPageIndex = page;
                            updatePageInfo();
                            updateNavigationButtons();
                        }
                    },
                    turned: function(event, page, view) {
                        isAnimating = false;
                        currentPageIndex = page;
                        updatePageInfo();
                        updateNavigationButtons();
                        // Preload adjacent pages after turn completes
                        setTimeout(() => preloadAdjacentPages(page), 100);
                    }
                }
            });

            // Set up navigation
            setupNavigation();
            
            // Preload first few pages
            setTimeout(() => preloadAdjacentPages(1), 500);

            // Hide loading overlay
            setTimeout(() => {
                $('#loading-overlay').fadeOut();
            }, 800);

        } catch (error) {
            console.error('Error creating flipbook:', error);
            alert('Error creating flipbook. Please try again.');
            $('#loading-overlay').hide();
        }
    }

    async function createCoverPage(coverData, type) {
        let imageUrl = null;
        
        try {
            if (coverData.fileId) {
                const arrayBuffer = await window.flipbookStorage.getFile(coverData.fileId);
                if (arrayBuffer) {
                    const blob = new Blob([arrayBuffer], { type: coverData.type || 'image/jpeg' });
                    imageUrl = URL.createObjectURL(blob);
                    loadedFileData[coverData.fileId] = imageUrl;
                }
            }
        } catch (error) {
            console.error('Error loading cover image:', error);
        }
        
        if (imageUrl) {
            return $(`
                <div class="page hard">
                    <div class="cover-content">
                        <img src="${imageUrl}" alt="Cover" class="cover-image" loading="eager">
                    </div>
                </div>
            `);
        } else {
            return createDefaultCoverPage(type);
        }
    }

    function createDefaultCoverPage(type) {
        const color = type === 'front' ? '#2c3e50' : '#34495e';
        
        return $(`
            <div class="page hard">
                <div class="default-cover" style="background: linear-gradient(135deg, ${color}, #7f8c8d);">
                    <div class="cover-icon-wrapper">
                        <i class="fas fa-book cover-icon"></i>
                    </div>
                </div>
            </div>
        `);
    }

    async function createImagePage(imageData, index) {
        let imageUrl = null;
        
        try {
            if (imageData.fileId) {
                const arrayBuffer = await window.flipbookStorage.getFile(imageData.fileId);
                if (arrayBuffer) {
                    const blob = new Blob([arrayBuffer], { type: imageData.type || 'image/jpeg' });
                    imageUrl = URL.createObjectURL(blob);
                    loadedFileData[imageData.fileId] = imageUrl;
                    pageCache[index] = imageUrl;
                }
            }
        } catch (error) {
            console.error(`Error loading image page ${index + 1}:`, error);
        }
        
        if (imageUrl) {
            return $(`
                <div class="page">
                    <div class="page-content">
                        <img src="${imageUrl}" alt="Page ${index + 1}" class="page-image" loading="lazy" decoding="async">
                    </div>
                </div>
            `);
        } else {
            return $(`
                <div class="page">
                    <div class="error-page">
                        <i class="fas fa-exclamation-triangle"></i>
                        <h3>Error loading image</h3>
                        <p>Content could not be loaded.</p>
                    </div>
                </div>
            `);
        }
    }

    function createBlankPage() {
        return $(`
            <div class="page">
                <div class="blank-page-content">
                </div>
            </div>
        `);
    }

    async function processPDF(pdfData) {
        const pages = [];
        
        try {
            pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
            
            if (!pdfData || !pdfData.fileId) {
                throw new Error('No valid PDF file ID provided');
            }

            const arrayBuffer = await window.flipbookStorage.getFile(pdfData.fileId);
            if (!arrayBuffer) {
                throw new Error('PDF file data not found in storage');
            }
            
            const typedArray = new Uint8Array(arrayBuffer);
            const pdfDocument = await pdfjsLib.getDocument({ data: typedArray }).promise;
            const numPages = pdfDocument.numPages;
            
            if (numPages === 0) {
                throw new Error('PDF has no pages');
            }

            // Process each page with consistent sizing
            for (let pageNum = 1; pageNum <= numPages; pageNum++) {
                try {
                    const page = await pdfDocument.getPage(pageNum);
                    const scale = 1.5; // Consistent scale for all pages
                    const viewport = page.getViewport({ scale: scale });

                    const canvas = document.createElement('canvas');
                    const context = canvas.getContext('2d');
                    
                    // Set consistent canvas size to prevent shifting
                    canvas.height = viewport.height;
                    canvas.width = viewport.width;

                    const renderContext = {
                        canvasContext: context,
                        viewport: viewport
                    };

                    await page.render(renderContext).promise;
                    const imageDataUrl = canvas.toDataURL('image/png', 0.9);

                    pages.push($(`
                        <div class="page">
                            <div class="page-content">
                                <img src="${imageDataUrl}" alt="Page ${pageNum}" class="page-image" loading="eager" decoding="sync">
                            </div>
                        </div>
                    `));
                } catch (pageError) {
                    console.error(`Error rendering PDF page ${pageNum}:`, pageError);
                    pages.push($(`
                        <div class="page">
                            <div class="error-page">
                                <i class="fas fa-exclamation-triangle"></i>
                                <h3>Error loading page ${pageNum}</h3>
                                <p>This page could not be rendered.</p>
                            </div>
                        </div>
                    `));
                }
            }
            
            pdfDocument.destroy();
            
        } catch (error) {
            console.error('Error processing PDF:', error);
            
            let errorMessage = 'There was an issue processing your PDF file.';
            if (error.message.includes('Invalid PDF structure')) {
                errorMessage = 'The uploaded file is not a valid PDF.';
            } else if (error.message.includes('No valid PDF data')) {
                errorMessage = 'PDF file data is missing or corrupted.';
            } else if (error.message.includes('PDF has no pages')) {
                errorMessage = 'The PDF file appears to be empty.';
            }
            
            pages.push($(`
                <div class="page">
                    <div class="error-page">
                        <i class="fas fa-exclamation-triangle"></i>
                        <h3>PDF Loading Error</h3>
                        <p>${errorMessage}</p>
                        <small>Please try uploading a different PDF file or use images instead.</small>
                    </div>
                </div>
            `));
        }

        return pages;
    }

    function setupNavigation() {
        // Simple navigation without complex debouncing
        $('#first-page').on('click', function() {
            if (!isAnimating && currentPageIndex !== 1) {
                $('#flipbook').turn('page', 1);
            }
        });

        $('#prev-page').on('click', function() {
            if (!isAnimating) {
                $('#flipbook').turn('previous');
            }
        });

        $('#next-page').on('click', function() {
            if (!isAnimating) {
                $('#flipbook').turn('next');
            }
        });

        $('#last-page').on('click', function() {
            if (!isAnimating && currentPageIndex !== totalPages) {
                $('#flipbook').turn('page', totalPages);
            }
        });

        // Control button handlers
        $('#fullscreen-btn').on('click', toggleFullscreen);
        $('#download-btn').on('click', downloadFlipbook);

        // Simplified touch and mouse events
        setupSimplifiedEvents();

        // Keyboard navigation
        $(document).on('keydown', function(e) {
            if (isAnimating) return;
            
            switch(e.keyCode) {
                case 37: // Left arrow
                    $('#flipbook').turn('previous');
                    e.preventDefault();
                    break;
                case 39: // Right arrow
                    $('#flipbook').turn('next');
                    e.preventDefault();
                    break;
                case 36: // Home
                    $('#flipbook').turn('page', 1);
                    e.preventDefault();
                    break;
                case 35: // End
                    $('#flipbook').turn('page', totalPages);
                    e.preventDefault();
                    break;
            }
        });

        updatePageInfo();
        updateNavigationButtons();
    }

    // Simplified event handling for better performance
    function setupSimplifiedEvents() {
        const $flipbook = $('#flipbook');
        
        // Simple touch handling
        $flipbook.on('touchstart', function(e) {
            if (e.touches.length === 1) {
                const touch = e.touches[0];
                touchStartX = touch.clientX;
                touchStartY = touch.clientY;
            }
        });

        $flipbook.on('touchend', function(e) {
            if (isAnimating) return;
            
            const touch = e.changedTouches[0];
            const deltaX = touch.clientX - touchStartX;
            const deltaY = touch.clientY - touchStartY;
            
            // Simple swipe detection
            if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 50) {
                if (deltaX > 0) {
                    $flipbook.turn('previous');
                } else {
                    $flipbook.turn('next');
                }
            }
        });

        // Simple mouse cursor
        $flipbook.on('mousemove', function(e) {
            const rect = this.getBoundingClientRect();
            const x = (e.clientX - rect.left) / rect.width;
            
            let cursor = 'grab';
            if (x < 0.2) {
                cursor = 'w-resize';
            } else if (x > 0.8) {
                cursor = 'e-resize';
            }
            
            $(this).css('cursor', cursor);
        });
    }

    // Simple preloading without excessive processing
    function preloadAdjacentPages(currentPage) {
        const preloadPages = [currentPage - 1, currentPage + 1];
        preloadPages.forEach(pageNum => {
            if (pageNum >= 1 && pageNum <= totalPages && !pageCache[pageNum]) {
                const pageElement = $(`#flipbook .page:nth-child(${pageNum})`);
                const img = pageElement.find('.page-image, .cover-image');
                if (img.length && img.attr('src')) {
                    const preloadImg = new Image();
                    preloadImg.src = img.attr('src');
                    pageCache[pageNum] = true;
                }
            }
        });
    }

    function updatePageInfo() {
        $('#current-page').text(currentPageIndex);
    }

    function updateNavigationButtons() {
        $('#first-page, #prev-page').prop('disabled', currentPageIndex <= 1);
        $('#next-page, #last-page').prop('disabled', currentPageIndex >= totalPages);
    }

    function toggleFullscreen() {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(err => {
                console.error(`Error attempting to enable fullscreen: ${err.message}`);
            });
            $('#fullscreen-btn i').removeClass('fa-expand').addClass('fa-compress');
        } else {
            document.exitFullscreen().catch(err => {
                console.error(`Error attempting to exit fullscreen: ${err.message}`);
            });
            $('#fullscreen-btn i').removeClass('fa-compress').addClass('fa-expand');
        }
    }

    function downloadFlipbook() {
        const dataStr = JSON.stringify(flipbookData, null, 2);
        const dataBlob = new Blob([dataStr], { type: 'application/json' });
        
        const link = document.createElement('a');
        link.href = URL.createObjectURL(dataBlob);
        link.download = `flipbook_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        
        showNotification('FlipBook data downloaded successfully!', 'success');
    }

    function showNotification(message, type = 'info') {
        const iconClass = type === 'success' ? 'fa-check-circle' : 
                         type === 'error' ? 'fa-exclamation-circle' : 'fa-info-circle';
        const colorClass = type === 'success' ? 'success' : 
                          type === 'error' ? 'error' : 'info';

        const $notification = $(`
            <div class="notification ${colorClass}">
                <i class="fas ${iconClass}"></i>
                <span>${message}</span>
            </div>
        `);

        $('body').append($notification);

        setTimeout(() => {
            $notification.fadeOut(() => $notification.remove());
        }, 3000);
    }

    // Handle window resize
    $(window).on('resize', function() {
        if ($('#flipbook').turn('is')) {
            setTimeout(() => {
                $('#flipbook').turn('resize');
            }, 100);
        }
    });

    // Handle fullscreen change
    $(document).on('fullscreenchange', function() {
        if (document.fullscreenElement) {
            $('#fullscreen-btn i').removeClass('fa-expand').addClass('fa-compress');
        } else {
            $('#fullscreen-btn i').removeClass('fa-compress').addClass('fa-expand');
        }
        
        setTimeout(() => {
            if ($('#flipbook').turn('is')) {
                $('#flipbook').turn('resize');
            }
        }, 200);
    });
    
    // Clean up function for object URLs
    function cleanupObjectURLs() {
        Object.values(loadedFileData).forEach(url => {
            if (url && url.startsWith('blob:')) {
                URL.revokeObjectURL(url);
            }
        });
        loadedFileData = {};
    }
    
    // Clean up on page unload
    $(window).on('beforeunload', cleanupObjectURLs);
    
    // Clean up when going back to upload page
    $('#back-to-upload').on('click', function() {
        if (confirm('Are you sure you want to go back? Your current flipbook will be lost.')) {
            cleanupObjectURLs();
            window.location.href = 'index.html';
        }
    });
});

// Enhanced CSS for smooth animations and proper image handling
$('<style>').text(`
    /* Smooth flipbook base styles */
    .flipbook {
        margin: 0 auto;
        background: transparent;
    }

    .page {
        background: white;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
        overflow: hidden;
        position: relative;
    }

    .page.hard {
        background: #f8f9fa;
        box-shadow: 0 6px 25px rgba(0, 0, 0, 0.2);
    }

    /* Prevent image shifting with consistent sizing */
    .page-image, .cover-image {
        width: 100%;
        height: 100%;
        object-fit: contain;
        object-position: center;
        transition: none; /* Remove transitions to prevent stuttering */
        image-rendering: optimizeQuality;
        backface-visibility: hidden; /* GPU optimization */
        transform: translateZ(0); /* Force GPU layer */
    }

    .page-content {
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        margin: 0;
        overflow: hidden;
    }

    .cover-content {
        width: 100%;
        height: 100%;
        position: relative;
        overflow: hidden;
    }

    /* Smooth loading states */
    .page-image[loading="eager"], 
    .cover-image[loading="eager"] {
        opacity: 1;
    }

    /* Error and blank page styles */
    .error-page, .blank-page-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        height: 100%;
        text-align: center;
        color: #6c757d;
    }

    .error-page i, .blank-page-icon {
        font-size: 3rem;
        margin-bottom: 1rem;
        color: #dc3545;
    }

    .blank-page-icon {
        color: #6c757d;
    }

    .default-cover {
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        position: relative;
    }

    .cover-icon-wrapper {
        text-align: center;
    }

    .cover-icon {
        font-size: 4rem;
        color: rgba(255, 255, 255, 0.8);
    }

    /* Notification styles */
    .notification {
        position: fixed;
        top: 20px;
        right: 20px;
        background: white;
        color: #333;
        padding: 1rem 2rem;
        border-radius: 8px;
        box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
        z-index: 1001;
        display: flex;
        align-items: center;
        gap: 0.75rem;
        animation: slideInRight 0.3s ease;
    }

    @keyframes slideInRight {
        from {
            transform: translateX(100%);
            opacity: 0;
        }
        to {
            transform: translateX(0);
            opacity: 1;
        }
    }

    .notification.success {
        border-left: 4px solid #28a745;
    }

    .notification.error {
        border-left: 4px solid #dc3545;
    }

    .notification.info {
        border-left: 4px solid #007bff;
    }

    .notification i {
        color: #007bff;
    }

    .notification.success i {
        color: #28a745;
    }

    .notification.error i {
        color: #dc3545;
    }

    /* Prevent text selection during page turns */
    .flipbook, .page, .page * {
        user-select: none;
        -webkit-user-select: none;
        -moz-user-select: none;
        -ms-user-select: none;
    }

    /* Loading overlay */
    .loading-overlay {
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0, 0, 0, 0.9);
        display: flex;
        justify-content: center;
        align-items: center;
        z-index: 9999;
    }

    .loading-content {
        text-align: center;
        color: white;
    }

    .loading-spinner {
        width: 60px;
        height: 60px;
        border: 4px solid rgba(255, 255, 255, 0.3);
        border-top: 4px solid #007bff;
        border-radius: 50%;
        animation: spin 1s linear infinite;
        margin: 0 auto 2rem;
    }

    @keyframes spin {
        0% { transform: rotate(0deg); }
        100% { transform: rotate(360deg); }
    }

    /* Ensure pages maintain aspect ratio and don't shift */
    .page {
        transform-style: preserve-3d;
        backface-visibility: hidden;
    }

    /* Smooth hover effects for navigation */
    .nav-btn:hover, .control-btn:hover {
        transform: translateY(-1px);
        transition: transform 0.2s ease;
    }

    .nav-btn:active, .control-btn:active {
        transform: translateY(0);
    }
`).appendTo('head');