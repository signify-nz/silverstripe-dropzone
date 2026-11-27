(function($) {

var _t = function (key, fallback) {
	return (window.ss && window.ss.i18n) ? window.ss.i18n._t(key, fallback) : fallback;
};

$('.dropzone-holder.backend').entwine({

	IFrameUrl: null,

	IFrameParams: null,

	getConfig: function (opt) {
		var config = this.data('config');

		return opt ? config[opt] : config;
	},

	openKickAssets: function () {
		var self = this;
		var config = this.getConfig();
		var method = this.data('dropzoneInterface').settings.uploadMultiple ? 'requestFiles' : 'requestFile';
		var perms = {
			canDelete: false,
			canUpload: false,
			canCreateFolder: false,
			allowedExtensions: config.acceptedFiles,
			folderID: config.folderID || 0
		};

		window.KickAssets[method](perms, function (response) {
			if(!response) return;

			var files = (method === 'requestFile') ? [response] : response;
			var ids = files.map(function (f) {
				return f.id;
			});

			self.requestFileTemplates(ids);
		});
	},

	openSelectDialog: function() {
		var config = this.getConfig();
		var url = config['urlSelectDialog'];
		var iParams = url.indexOf('?');

		// Keep any query string on the field's link (e.g. stage/locale) to append to each request
		this.setIFrameUrl(iParams > -1 ? url.substr(0, iParams) : url);
		this.setIFrameParams(iParams > -1 ? url.substr(iParams + 1) : '');

		if(window.KickAssets) {
			this.openKickAssets();
		}
		else {
			this.openFilePicker();
		}
	},

	buildSelectUrl: function (action, params) {
		var qs = [$.param(params || {}), this.getIFrameParams()].filter(Boolean).join('&');

		return this.getIFrameUrl().replace(/\/$/, '') + '/' + action + (qs ? '?' + qs : '');
	},

	openFilePicker: function () {
		var self = this;
		var multiple = !!this.data('dropzoneInterface').settings.uploadMultiple;
		var state = {
			folderID: this.getConfig('folderID') || 0,
			q: '',
			page: 0,
			selected: [],
			request: 0
		};

		var $dialog = $(
			'<dialog class="dropzone-picker">' +
				'<div class="dropzone-picker__header">' +
					'<h4 class="dropzone-picker__title"></h4>' +
					'<button type="button" class="dropzone-picker__close btn btn-link">&times;</button>' +
				'</div>' +
				'<div class="dropzone-picker__toolbar">' +
					'<nav class="dropzone-picker__breadcrumbs"></nav>' +
					'<input type="search" class="dropzone-picker__search form-control">' +
				'</div>' +
				'<ul class="dropzone-picker__list"></ul>' +
				'<div class="dropzone-picker__footer">' +
					'<button type="button" class="dropzone-picker__more btn btn-outline-secondary"></button>' +
					'<span class="dropzone-picker__status"></span>' +
					'<button type="button" class="dropzone-picker__cancel btn btn-secondary"></button>' +
					'<button type="button" class="dropzone-picker__attach btn btn-primary" disabled></button>' +
				'</div>' +
			'</dialog>'
		);
		var $list = $dialog.find('.dropzone-picker__list');
		var $crumbs = $dialog.find('.dropzone-picker__breadcrumbs');
		var $search = $dialog.find('.dropzone-picker__search');
		var $status = $dialog.find('.dropzone-picker__status');
		var $more = $dialog.find('.dropzone-picker__more');
		var $attach = $dialog.find('.dropzone-picker__attach');

		$dialog.find('.dropzone-picker__title').text(
			multiple ? _t('Dropzone.CHOOSEFILES', 'Choose existing files') : _t('Dropzone.CHOOSEFILE', 'Choose an existing file')
		);
		$dialog.find('.dropzone-picker__close').attr('aria-label', _t('Dropzone.CLOSE', 'Close'));
		$search.attr('placeholder', _t('Dropzone.SEARCHFILES', 'Search all files'));
		$more.text(_t('Dropzone.LOADMORE', 'Load more')).hide();
		$dialog.find('.dropzone-picker__cancel').text(_t('Dropzone.CANCEL', 'Cancel'));

		var updateAttachButton = function () {
			var label = _t('Dropzone.ATTACHSELECTED', 'Attach');
			if (state.selected.length) {
				label += ' (' + state.selected.length + ')';
			}
			$attach.text(label).prop('disabled', !state.selected.length);
		};

		var isSelected = function (id) {
			return state.selected.indexOf(id) > -1;
		};

		var toggle = function ($item) {
			var id = $item.data('file-id');
			if (isSelected(id)) {
				state.selected.splice(state.selected.indexOf(id), 1);
			}
			else if (multiple) {
				state.selected.push(id);
			}
			else {
				state.selected = [id];
				$list.find('.is-selected').removeClass('is-selected').attr('aria-selected', 'false');
			}
			$item.toggleClass('is-selected', isSelected(id)).attr('aria-selected', isSelected(id) ? 'true' : 'false');
			updateAttachButton();
		};

		var render = function (data, append) {
			if (!append) {
				$list.empty();
				$list.scrollTop(0);
			}

			$crumbs.empty();
			if (data.search) {
				$crumbs.text(_t('Dropzone.SEARCHRESULTS', 'Search results'));
			}
			else {
				$.each(data.breadcrumbs || [], function (i, crumb) {
					if (i) {
						$crumbs.append(' / ');
					}
					if (i === data.breadcrumbs.length - 1) {
						$('<strong />').text(crumb.title).appendTo($crumbs);
					}
					else {
						$('<a href="#" class="dropzone-picker__folder-link" />')
							.text(crumb.title)
							.data('folder-id', crumb.id)
							.appendTo($crumbs);
					}
				});
			}

			$.each(data.folders || [], function (i, folder) {
				$('<li class="dropzone-picker__item dropzone-picker__item--folder" tabindex="0" />')
					.data('folder-id', folder.id)
					.append(
						$('<span class="dropzone-picker__thumb" />').append($('<img alt="" />').attr('src', data.folderIcon)),
						$('<span class="dropzone-picker__name truncate" />').text(folder.title)
					)
					.appendTo($list);
			});

			$.each(data.files || [], function (i, file) {
				var $img = $('<img alt="" />')
					.attr('src', file.thumbnail || file.icon)
					.on('error', function () {
						if (this.src.indexOf(file.iconFallback) === -1) {
							this.src = file.iconFallback;
						}
					});

				$('<li class="dropzone-picker__item dropzone-picker__item--file" tabindex="0" role="option" />')
					.data('file-id', file.id)
					.attr('title', file.name)
					.attr('aria-selected', isSelected(file.id) ? 'true' : 'false')
					.toggleClass('is-selected', isSelected(file.id))
					.append(
						$('<span class="dropzone-picker__thumb" />').append($img),
						$('<span class="dropzone-picker__name truncate" />').text(file.title),
						$('<span class="dropzone-picker__meta" />').text(file.size || '')
					)
					.appendTo($list);
			});

			if (!$list.children().length) {
				$('<li class="dropzone-picker__empty" />')
					.text(data.search ? _t('Dropzone.NOMATCHES', 'No files match your search.') : _t('Dropzone.EMPTYFOLDER', 'This folder is empty.'))
					.appendTo($list);
			}

			$more.toggle(!!data.hasMore);
		};

		var load = function (append) {
			var requestID = ++state.request;
			if (!append) {
				state.page = 0;
			}
			$status.text(_t('Dropzone.LOADING', 'Loading...'));
			$more.prop('disabled', true);

			$.ajax({
				url: self.buildSelectUrl('files', {folderID: state.folderID, q: state.q, page: state.page}),
				dataType: 'json'
			}).done(function (data) {
				if (requestID !== state.request) return;
				render(data, append);
				$status.text('');
			}).fail(function (xhr) {
				if (requestID !== state.request) return;
				$status.text(_t('Dropzone.LOADERROR', 'Sorry, the files could not be loaded.') + ' (' + xhr.status + ')');
			}).always(function () {
				$more.prop('disabled', false);
			});
		};

		var openFolder = function (id) {
			state.folderID = id;
			state.q = '';
			$search.val('');
			load(false);
		};

		var close = function () {
			if ($dialog[0].open) {
				$dialog[0].close();
			}
		};

		var attachSelected = function () {
			if (!state.selected.length) return;
			self.requestFileTemplates(state.selected.slice());
			close();
		};

		var searchTimer;
		$search.on('input', function () {
			clearTimeout(searchTimer);
			searchTimer = setTimeout(function () {
				state.q = String($search.val() || '').trim();
				load(false);
			}, 300);
		});
		// Stop enter in the search box from submitting anything / closing the dialog
		$search.on('keydown', function (e) {
			if (e.key === 'Enter') e.preventDefault();
		});

		$dialog.on('click', '.dropzone-picker__folder-link', function (e) {
			e.preventDefault();
			openFolder($(this).data('folder-id'));
		});
		$dialog.on('click', '.dropzone-picker__item--folder', function () {
			openFolder($(this).data('folder-id'));
		});
		$dialog.on('click', '.dropzone-picker__item--file', function () {
			toggle($(this));
		});
		$dialog.on('dblclick', '.dropzone-picker__item--file', function () {
			if (!isSelected($(this).data('file-id'))) {
				toggle($(this));
			}
			attachSelected();
		});
		$dialog.on('keydown', '.dropzone-picker__item', function (e) {
			if (e.key !== 'Enter' && e.key !== ' ') return;
			e.preventDefault();
			$(this).trigger('click');
		});
		$more.on('click', function () {
			state.page++;
			load(true);
		});
		$attach.on('click', attachSelected);
		$dialog.find('.dropzone-picker__cancel, .dropzone-picker__close').on('click', close);
		// Clicking the backdrop closes the dialog
		$dialog.on('click', function (e) {
			if (e.target === this) close();
		});
		$dialog.on('close', function () {
			clearTimeout(searchTimer);
			$dialog.remove();
		});

		$dialog.appendTo(document.body);
		$dialog[0].showModal();
		updateAttachButton();
		load(false);
	},

	requestFileTemplates: function (ids) {
		if(!ids || !ids.length) return;
		var self = this;
		$.ajax({
			url: this.buildSelectUrl('filesbyid', {ids: ids.join(',')}),
			dataType: 'json',
			success: function (json) {
				json.forEach(function(item) {
					self.attachFile(item.id, item.html);
				});
			}
		});
	},

	attachFile: function (id, html) {
		var uploader = this.data('dropzoneInterface');
		var DroppedFile = this.data('dropzoneFile');

		// Already attached to this field, don't add it twice
		if(uploader.settings.uploadMultiple && uploader.node.querySelector('.attached-file-inputs input[value="' + id + '"]')) {
			return;
		}

		var file = new DroppedFile(uploader, {serverID: id});
		var $li = $(html);

		if(!uploader.settings.uploadMultiple) {
			uploader.clear();
		}

		uploader.droppedFiles.push(file);
		file.createInput();
		$(uploader.settings.previewsContainer).append($li);
		uploader.bindEvents($li[0], id);
	}
});

$('.dropzone-holder.backend a.dropzone-select-existing').entwine({
	onclick: function(e) {
		e.preventDefault();
		this.closest('.dropzone-holder').openSelectDialog();
	}
});

$('.file-attachment-field-previews .file-icon, .file-attachment-field-previews .file-meta').entwine({
	onclick: function(e) {
		e.preventDefault();

		var parent = $(this).parents('li');

		window.open(parent.data('file-link') , '_blank');
	}
})

})(jQuery);
