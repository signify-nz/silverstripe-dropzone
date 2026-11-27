<?php

namespace UncleCheese\Dropzone;

use SilverStripe\Assets\Folder;
use SilverStripe\Assets\Image;
use SilverStripe\Assets\Storage\AssetContainer;
use SilverStripe\Core\Extension;
use SilverStripe\Core\Manifest\ModuleResourceLoader;

/**
 * Adds helper methods to the core {@link File} object
 *
 * @package unclecheese/dropzone
 * @author  Uncle Cheese <unclecheese@leftandmain.com>
 */
class DropzoneFile extends Extension
{


    /**
     * Helper method for determining if this is an Image
     *
     * @return boolean
     */
    public function IsImage()
    {
        return $this->getOwner() instanceof Image;
    }


    /**
     * Gets a thumbnail for this file given a size. If it's an Image,
     * it will render the actual file. If not, it will provide an icon based
     * on the extension.
     *
     * @param  int $w The width of the image
     * @param  int $h The height of the image
     * @return AssetContainer|null
     */
    public function getPreviewThumbnail($w = null, $h = null)
    {
        $owner = $this->getOwner();
        $config = FileAttachmentField::config();

        if (!$w) {
            $w = $config->get('grid_thumbnail_width');
        }
        if (!$h) {
            $h = $config->get('grid_thumbnail_height');
        }

        if ($owner instanceof Image && $owner->exists()) {
            return $owner->Fill($w, $h);
        }

        $sizes = (array) $config->get('icon_sizes');
        if (!$sizes) {
            return null;
        }
        sort($sizes);

        // Smallest icon that is at least as wide as requested, else the largest available
        $size = end($sizes);
        foreach ($sizes as $candidate) {
            if ($w <= $candidate) {
                $size = $candidate;
                break;
            }
        }

        $type = $owner instanceof Folder ? '_folder' : strtolower((string) $owner->getExtension());
        $path = $type ? $this->getFilenameForType($type, $size) : null;
        if (!$path || !file_exists($path)) {
            $path = $this->getFilenameForType('_blank', $size);
        }

        $image = Image::create();
        $image->setFromLocalFile($path, basename($path));

        return $image;
    }


    /**
     * Gets the absolute filesystem path to the icon for an extension and size
     *
     * @param  string $ext  The extension of the file, e.g. "pdf"
     * @param  int    $size The size of the image
     * @return string
     */
    protected function getFilenameForType($ext, $size)
    {
        return ModuleResourceLoader::singleton()
            ->resolveResource(sprintf(
                'unclecheese/dropzone:images/file-icons/%spx/%s.png',
                $size,
                strtolower($ext)
            ))
            ->getPath();
    }
}
