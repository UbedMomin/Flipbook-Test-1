document.addEventListener('DOMContentLoaded', function() {
    // Reference to the button and file input
    const button = document.getElementById('addImageButton');
    const fileInput = document.getElementById('imageInput');
    const imagePreview = document.getElementById('imagePreview');

    // When button is clicked, trigger the file input
    button.addEventListener('click', function(e) {
        e.preventDefault();
        fileInput.click(); // Opens the file selector
    });

    // When a file is selected, display the image
    fileInput.addEventListener('change', function() {
        const file = this.files[0]; // Get the first selected file
        if (file && file.type.startsWith('image/')) {
            const reader = new FileReader();
            
            reader.onload = function(e) {
                // Create an image element and set its source to the file data
                const img = document.createElement('img');
                img.src = e.target.result;
                imagePreview.innerHTML = ''; // Clear previous image
                imagePreview.appendChild(img); // Add new image
            };
            
            reader.readAsDataURL(file); // Read the file as a data URL
        } else {
            alert('Please select a valid image file!');
        }
    });
});