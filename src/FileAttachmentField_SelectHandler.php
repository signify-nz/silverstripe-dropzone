<?php

namespace UncleCheese\Dropzone;

use SilverStripe\Assets\File;
use SilverStripe\Assets\Folder;
use SilverStripe\Assets\Image;
use SilverStripe\Control\HTTPRequest;
use SilverStripe\Control\HTTPResponse;
use SilverStripe\Control\RequestHandler;
use SilverStripe\Core\ClassInfo;
use SilverStripe\ORM\DataList;
use Throwable;

/**
 * Backs the "choose from existing files" picker of a {@link FileAttachmentField}.
 *
 * Reached via the field's "select" URL, e.g. .../field/MyFiles/select/files
 *
 *  - files:     JSON listing of the folders and files in a folder (or matching a search)
 *  - filesbyid: JSON list of rendered attachment templates for the chosen file IDs
 *
 * @package unclecheese/silverstripe-dropzone
 */
class FileAttachmentField_SelectHandler extends RequestHandler
{
    private static $allowed_actions = [
        'files',
        'filesbyid',
    ];

    /**
     * Number of files returned per page by the "files" action
     *
     * @var int
     */
    private static $page_length = 50;

    /**
     * Pixel size of the icons/thumbnails shown in the picker
     *
     * @var int
     */
    private static $picker_thumbnail_size = 48;

    protected FileAttachmentField $field;

    public function __construct(FileAttachmentField $field)
    {
        $this->field = $field;
        parent::__construct();
    }

    /**
     * List the sub-folders and files of a folder, or the files matching a search term.
     *
     * GET params: folderID (int), q (string), page (int, zero based)
     *
     * @param  HTTPRequest $request
     * @return HTTPResponse
     */
    public function files(HTTPRequest $request)
    {
        if (!$this->field->CanAttach()) {
            return $this->httpError(403);
        }

        $search = trim((string) $request->getVar('q'));
        $page = max(0, (int) $request->getVar('page'));
        $limit = max(1, (int) $this->config()->get('page_length'));

        $folder = null;
        $folderID = (int) $request->getVar('folderID');
        if ($folderID) {
            $folder = Folder::get()->byID($folderID);
            if (!$folder || !$folder->canView()) {
                $folder = null;
                $folderID = 0;
            }
        }

        $files = $this->getFileList();
        $folders = [];

        if ($search !== '') {
            $files = $files
                ->filterAny([
                    'Name:PartialMatch' => $search,
                    'Title:PartialMatch' => $search,
                ])
                ->sort('Title');
        } else {
            $files = $files->filter('ParentID', $folderID)->sort('Name');

            // Only list sub folders on the first page
            if ($page === 0) {
                foreach (Folder::get()->filter('ParentID', $folderID)->sort('Name') as $child) {
                    if ($child->canView()) {
                        $folders[] = [
                            'id' => (int) $child->ID,
                            'title' => $child->getTitle(),
                        ];
                    }
                }
            }
        }

        $total = $files->count();
        $items = [];
        foreach ($files->limit($limit, $page * $limit) as $file) {
            if ($file->canView()) {
                $items[] = $this->serialiseFile($file);
            }
        }

        return $this->jsonResponse([
            'search' => $search,
            'folderID' => $folderID,
            'breadcrumbs' => $this->getBreadcrumbs($folder),
            'folders' => $folders,
            'files' => $items,
            'hasMore' => ($page + 1) * $limit < $total,
            'multiple' => (bool) $this->field->IsMultiple(),
            'folderIcon' => $this->getIconURL('_folder'),
        ]);
    }

    /**
     * Render the attachment template for each of the requested files, and mark them
     * as valid for this field so they pass validation on form submission.
     *
     * GET params: ids (comma separated list of File IDs)
     *
     * @param  HTTPRequest $request
     * @return HTTPResponse
     */
    public function filesbyid(HTTPRequest $request)
    {
        if (!$this->field->CanAttach()) {
            return $this->httpError(403);
        }

        $ids = array_values(array_filter(array_map('intval', explode(',', (string) $request->getVar('ids')))));
        if (!$ids) {
            return $this->jsonResponse([]);
        }

        $validIDs = [];
        $json = [];
        foreach ($this->getFileList()->byIDs($ids) as $file) {
            if (!$file->canView()) {
                continue;
            }

            $html = $this->field
                ->customise([
                    'File' => $file,
                    'Scope' => $this->field,
                ])
                ->renderWith('UncleCheese\\Dropzone\\Includes\\FileAttachmentField_attachments');

            $validIDs[] = (int) $file->ID;
            $json[] = [
                'id' => (int) $file->ID,
                'html' => $html->forTemplate(),
            ];
        }

        $this->field->addValidFileIDs($validIDs);

        return $this->jsonResponse($json);
    }

    /**
     * Files (not folders) that are compatible with the field's relation class
     * and accepted file extensions.
     *
     * @return DataList
     */
    protected function getFileList()
    {
        $class = $this->field->getFileClass();
        if (!$class || !is_a($class, File::class, true)) {
            $class = File::class;
        }

        $list = DataList::create($class)
            ->exclude('ClassName', array_values(ClassInfo::subclassesFor(Folder::class)));

        $extensions = $this->field->getAcceptedFileExtensions();
        if ($extensions) {
            $list = $list->filter('Name:EndsWith:nocase', array_map(function ($ext) {
                return '.' . $ext;
            }, $extensions));
        }

        return $list;
    }

    /**
     * @param  Folder|null $folder
     * @return array
     */
    protected function getBreadcrumbs($folder)
    {
        $crumbs = [];
        while ($folder && $folder->exists()) {
            array_unshift($crumbs, [
                'id' => (int) $folder->ID,
                'title' => $folder->getTitle(),
            ]);
            $folder = $folder->Parent();
        }

        array_unshift($crumbs, [
            'id' => 0,
            'title' => _t('FileAttachmentField.ROOTFOLDER', 'Files'),
        ]);

        return $crumbs;
    }

    /**
     * @param  File $file
     * @return array
     */
    protected function serialiseFile(File $file)
    {
        $size = (int) $this->config()->get('picker_thumbnail_size');
        $thumbnail = null;

        if ($file instanceof Image && $file->exists()) {
            try {
                $resized = $file->Fill($size, $size);
                $thumbnail = $resized ? $resized->getURL() : null;
            } catch (Throwable $e) {
                // Fall back to the file type icon if the image can't be manipulated
                $thumbnail = null;
            }
        }

        $ext = strtolower((string) $file->getExtension());

        return [
            'id' => (int) $file->ID,
            'title' => $file->getTitle(),
            'name' => $file->Name,
            'size' => $file->getSize(),
            'thumbnail' => $thumbnail,
            'icon' => $this->getIconURL($ext ?: '_blank'),
            'iconFallback' => $this->getIconURL('_blank'),
        ];
    }

    /**
     * URL to one of the module's file type icons, at the closest available size
     *
     * @param  string $type e.g. "pdf", "_folder", "_blank"
     * @return string
     */
    protected function getIconURL($type)
    {
        $want = (int) $this->config()->get('picker_thumbnail_size');
        $sizes = (array) FileAttachmentField::config()->get('icon_sizes');
        sort($sizes);

        $size = end($sizes);
        foreach ($sizes as $candidate) {
            if ($want <= $candidate) {
                $size = $candidate;
                break;
            }
        }

        return $this->field->RootThumbnailsDir() . '/' . $size . 'px/' . $type . '.png';
    }

    /**
     * @param  mixed $data
     * @return HTTPResponse
     */
    protected function jsonResponse($data)
    {
        $response = HTTPResponse::create(json_encode($data));
        $response->addHeader('Content-Type', 'application/json; charset=utf-8');

        return $response;
    }
}
