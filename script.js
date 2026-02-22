// Global Variables
let wavesurfer;
let audioBuffer = null;

// UI Elements
const audioInput = document.getElementById('audio-input');
const trimBtn = document.getElementById('trim-btn');
const playBtn = document.getElementById('play-btn');
const playSelectionBtn = document.getElementById('play-selection-btn');
const downloadLink = document.getElementById('download-link');
const startTimeText = document.getElementById('start-time');
const endTimeText = document.getElementById('end-time');
const statusText = document.getElementById('status-text');

// Video Elements
const videoElement = document.getElementById('main-video');
const videoContainer = document.getElementById('video-container');

// Initialize Wavesurfer with Regions
wavesurfer = WaveSurfer.create({
    container: '#waveform',
    waveColor: '#555',
    progressColor: '#00d1b2',
    plugins: [
        WaveSurfer.regions.create({})
    ]
});

// --- File Selection Logic ---
audioInput.addEventListener('change', function(e) {
    const file = e.target.files[0];
    if (file) {
        handleUpload(file);
    }
});

function handleUpload(file) {
    const reader = new FileReader();
    const progressFill = document.getElementById('progress-fill');
    document.getElementById('progress-container').style.display = 'block';

    const isVideo = file.type.includes('video');

    reader.onprogress = (e) => {
        if (e.lengthComputable) {
            const percent = Math.round((e.loaded / e.total) * 100);
            progressFill.style.width = percent + '%';
            document.getElementById('progress-text').innerText = percent + '%';
        }
    };

    reader.onload = (e) => {
        const arrayBuffer = e.target.result;
        const blobUrl = URL.createObjectURL(file);

        // Video Preview handling
        if (isVideo) {
            videoContainer.style.display = 'block';
            videoElement.src = blobUrl;
            videoElement.muted = false; // Default unmuted
            statusText.innerText = "Extracting Audio from Video...";
        } else {
            videoContainer.style.display = 'none';
            videoElement.src = "";
            statusText.innerText = "Loading Audio: " + file.name;
        }

        // Load into Wavesurfer
        wavesurfer.loadBlob(file);
        
        // Audio Decoding for Trimming
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        audioCtx.decodeAudioData(arrayBuffer, (buffer) => {
            audioBuffer = buffer;
            statusText.innerText = isVideo ? "Video Audio Ready!" : "Audio Ready!";
            console.log("Buffer Loaded");
        }, (err) => {
            alert("Error decoding file: " + err);
        });
    };
    reader.readAsArrayBuffer(file);
}

// --- Wavesurfer Events ---
wavesurfer.on('ready', () => {
    trimBtn.disabled = false;
    playBtn.disabled = false;
    playSelectionBtn.disabled = false;
    
    wavesurfer.clearRegions();
    const region = wavesurfer.addRegion({
        start: 0,
        end: wavesurfer.getDuration() / 4,
        color: 'rgba(0, 209, 178, 0.3)',
        drag: true,
        resize: true
    });

    updateTimeDisplay(region.start, region.end);
});

wavesurfer.on('region-updated', (region) => {
    updateTimeDisplay(region.start, region.end);
});

// Sync Video with Wavesurfer
wavesurfer.on('play', () => videoElement.play());
wavesurfer.on('pause', () => videoElement.pause());
wavesurfer.on('seek', (progress) => {
    if (videoElement.src) {
        videoElement.currentTime = progress * videoElement.duration;
    }
});

function updateTimeDisplay(start, end) {
    if(startTimeText && endTimeText) {
        startTimeText.innerText = start.toFixed(2);
        endTimeText.innerText = end.toFixed(2);
    }
}

// --- Button Actions ---

playBtn.onclick = () => wavesurfer.playPause();

playSelectionBtn.onclick = () => {
    const region = Object.values(wavesurfer.regions.list)[0];
    if (region) region.play();
};

// Mute/Unmute Functionality
function toggleMute() {
    if (videoElement) {
        videoElement.muted = !videoElement.muted;
        return videoElement.muted;
    }
}

// --- Trim & Download Logic ---
trimBtn.onclick = async () => {
    const region = Object.values(wavesurfer.regions.list)[0];
    if (!region || !audioBuffer) return alert("Please load a file first!");

    const start = region.start;
    const end = region.end;
    const duration = end - start;
    const sampleRate = audioBuffer.sampleRate;
    const length = Math.floor(duration * sampleRate);
    
    const offlineCtx = new OfflineAudioContext(audioBuffer.numberOfChannels, length, sampleRate);
    const source = offlineCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(offlineCtx.destination);
    source.start(0, start, duration);

    try {
        const renderedBuffer = await offlineCtx.startRendering();
        const wavBlob = bufferToWave(renderedBuffer, length);
        const url = URL.createObjectURL(wavBlob);
        
        if (downloadLink) {
            downloadLink.href = url;
            downloadLink.download = "trimmed_audio.wav";
            downloadLink.style.display = 'inline-block';
            alert("Trim Successful!");
        }
    } catch (err) { console.error(err); }
};

// --- Helper: WAV Encoder ---
function bufferToWave(abuffer, len) {
    let numOfChan = abuffer.numberOfChannels,
        length = len * numOfChan * 2 + 44,
        buffer = new ArrayBuffer(length),
        view = new DataView(buffer),
        channels = [], i, sample, offset = 0, pos = 0;

    const setUint16 = (d) => { view.setUint16(pos, d, true); pos += 2; };
    const setUint32 = (d) => { view.setUint32(pos, d, true); pos += 4; };

    setUint32(0x46464952); setUint32(length - 8); setUint32(0x45564157);
    setUint32(0x20746d66); setUint32(16); setUint16(1); setUint16(numOfChan);
    setUint32(abuffer.sampleRate); setUint32(abuffer.sampleRate * 2 * numOfChan);
    setUint16(numOfChan * 2); setUint16(16); setUint32(0x61746164); setUint32(length - pos - 4);

    for(i = 0; i < numOfChan; i++) channels.push(abuffer.getChannelData(i));
    while(pos < length) {
        for(i = 0; i < numOfChan; i++) {
            sample = Math.max(-1, Math.min(1, channels[i][offset]));
            sample = (0.5 + sample < 0 ? sample * 32768 : sample * 32767)|0;
            view.setInt16(pos, sample, true); pos += 2;
        }
        offset++;
    }
    return new Blob([buffer], {type: "audio/wav"});
}
