"""Only the SoundCloud catalog needs this override; playback uses the widget."""
from yt_dlp.extractor.soundcloud import SoundcloudSearchIE


class _VibeSearchIE(SoundcloudSearchIE, plugin_name='vibe'):
    # yt-dlp probes the original image with a HEAD request per row. The UI
    # uses only the fixed-size JPEG, whose extension is already known.
    _ARTWORK_MAP = {'t500x500': 500}
