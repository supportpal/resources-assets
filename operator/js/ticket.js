(function ($, window, document, undefined) {
  /**
   * Functions to handle a specific ticket.
   *
   * @param {object} parameters
   * @constructor
   */
  function Ticket(parameters) {
    "use strict";

    /**
     * Default parameters.
     *
     * @type {object}
     */
    var defaults = {
      ticketId: null,
      ticketChannel: null,
      userId: null,
      brandId: null,
      departmentId: null,
      notesPosition: null,
      replyOrder: null,
      forwardFileUpload: null,
      ticketGridUrl: null,
      replyTemplate: '',
      selfservice: true
    };

    /**
     * If the Datatables have been loaded
     *
     * @type {object}
     */
    var datatablesLoaded = {
      'escalationRules': false
    };

    /**
     * Default selectize plugins.
     *
     * @type {string[]}
     */
    var selectizePlugins = ['restore_on_backspace', 'remove_button'];

    /**
     * Show a success / failure message for a short period.
     */
    var showFeedback = function (failure) {
      failure = failure || false;
      if ($('.sp-ticket-update').length) {
        $('.sp-ticket-update.' + (failure ? 'sp-alert-error' : 'sp-alert-success')).show(500).delay(5000).hide(500);
      } else {
        if (failure) {
          Swal.fire(Lang.get('messages.error'), Lang.get('messages.general_error'), 'error');
        }
      }
    };

    /**
     * Function to run every time a store / update message AJAX call is made.
     *
     * @param form
     */
    var always_message_handler = function (form) {
      // Reset form
      form.find('textarea').prop('disabled', false);
      form.find('button[type="submit"]').prop('disabled', false);

      // Remove draft related elements
      App.OperatorDraftMessage.setHasDraft(form, false);
    };

    /**
     * Pre-process the createMessage and updateMessage form functions. This will return false
     * if the message should not be processed.
     *
     * @param $form
     * @param $textarea
     * @returns {boolean}
     */
    var handleMessageForm = function ($form, $textarea) {
      var textarea_id = $textarea.prop('id');
      if (tinymce.get(textarea_id)) {
        var editor = $textarea.editor(),
          content = editor.plugins.content.getText(),
          message = null,
          isEmpty = content.length === 0,
          isTooLong = typeof editor.plugins.limiter !== "undefined" && editor.plugins.limiter.exceedsCharacterLimit();

        // Validation.
        // We're using manual validation here because jquery validate does not support multiple fields with the
        // same name. We use the same name for replies and notes so this causes a problem.
        if (isEmpty) {
          message = Lang.get('validation.required', {
            'attribute': Lang.get('general.text').toLowerCase()
          });
        } else if (isTooLong) {
          message = Lang.get('validation.max.string', {
            'attribute': Lang.get('general.text').toLowerCase(),
            'max': editor.options.get('character_limit')
          });
        }
        var error_id = textarea_id + '-error';
        if (message !== null) {
          if ($("#" + error_id).length === 0) {
            $textarea.parents('.sp-form-row, .sp-message-text-edit').addClass('sp-input-has-error');
            $(editor.getContainer()).after('<span id="' + error_id + '" class="sp-input-error"></span>');
          }
          $('#' + error_id).text(message).show();
          return false;
        } else {
          $('#' + error_id).hide();
        }
      }

      // Remove 'split' checkboxes from form data
      $form.find('input[name="split"]').remove();

      // We want to disable all textarea's except the one that we want to submit (otherwise serializeArray contains everything).
      $form.find('textarea:not(#' + textarea_id + ')').prop('disabled', true);

      // Disable the submit button, so they don't submit multiple messages.
      $form.find('button[type="submit"]').prop('disabled', true);
    };

    /**
     * Insert a message into the DOM.
     *
     * @param {string} html
     */
    this.insertMessage = function (html) {
      var $message = App.TicketView.insertMessage($(html));

      // If a message, make it visible.
      if ($message.data('type').startsWith('message_')) {
        instance.showMessage($message);
      }
      App.OperatorTicketView.markAsNew($message);
      return $message;
    };

    /**
     * Makes a message view visible (not collapsed).
     *
     * @param message
     */
    this.showMessage = function (message) {
      App.OperatorTicketView.showMessage(message);
    };

    /**
     * Create a new message reply to the user or new operator note.
     *
     * @param $form
     * @param $textarea
     * @returns {boolean}
     */
    this.createMessage = function ($form, $textarea) {
      var self = this;

      // Validation & remove unnecessary items from the form.
      if (handleMessageForm($form, $textarea) === false) {
        return false;
      }

      // Now that we've modified the form, add the ticket id to the POST data.
      var data = $form.serializeArray();
      data.push({
        name: 'text',
        value: this.normaliseMessage($textarea.editor().getContent({
          withoutCursorMarker: true
        }))
      });
      data.push({
        name: 'ticket[0]',
        value: $form.find(':input[name=ticket_id]').val()
      });

      // Stop the draft auto-save trying to run while a store is in progress.
      App.OperatorDraftMessage.disableAutoSave();
      $.ajax({
        url: laroute.route('ticket.operator.message.store'),
        type: 'POST',
        data: data,
        dataType: 'json'
      }).done(function (response) {
        if (response.status != 'success') {
          showFeedback(true);
          $form.trigger('supportpal.new_message:failed');
          return;
        }

        // Add message
        showFeedback();
        const $message = self.insertMessage(response.data.view);
        $form.trigger('supportpal.new_message:success', [$textarea]);

        // Only clear the editor if it's a tinymce instance
        if (tinymce.get($textarea.prop('id'))) {
          // Clear current text
          $textarea.editor().setContent('');
          var replyType = $form.find('input[name="reply_type"]').val();

          // Only add the reply template back to the message reply box (not notes).
          if (replyType == '1') {
            self.setNoteDraft($textarea.editor().getContent({
              withoutCursorMarker: true
            }));
          } else if (replyType == '2') {
            self.setForwardDraft($textarea.editor().getContent({
              withoutCursorMarker: true
            }));
          } else {
            $textarea.editor().setContent(parameters.replyTemplate);
            self.setMessageDraft($textarea.editor().getContent({
              withoutCursorMarker: true
            }));
          }

          // Remove draft icon in quick action
          $('.sp-reply-type .sp-action[data-type=' + replyType + '] .sp-draft-icon').addClass('sp:hidden');
        }

        // If posting a reply to the user, update the status in the notes and forwarding box.
        if ($form.find('input[name="reply_type"]').val() == '0') {
          App.OperatorTicketView.setToStatus($('.message-form').find('select[name="to_status"]').val());
        }

        // Clear ticket attachments
        $form.find('input[name^=attachment]:not(:first)').remove();
        $form.find('ul.sp-attached-files').find('li:not(:first)').remove();

        // Keep the form open after submitting, focus on the editor again.
        $textarea.editor().focus();

        // Redirect to the ticket grid
        if (response.data.redirect !== false) {
          window.location.href = response.data.redirect;
        }

        // Scroll to message
        $message[0].scrollIntoView({
          behavior: 'smooth'
        });
      }).fail(function () {
        showFeedback(true);
      }).always(function () {
        App.OperatorDraftMessage.enableAutoSave();
        always_message_handler($form);
        self.updateEscalationsTable();
      });
    };

    /**
     * Edit an existing message.
     *
     * @param $form
     * @param $textarea
     */
    this.updateMessage = function ($form, $textarea) {
      // Validation.
      if (handleMessageForm($form, $textarea) === false) {
        return false;
      }
      var self = this;
      var data = $form.serializeArray();
      data.push({
        name: 'text',
        value: this.normaliseMessage($textarea.editor().getContent({
          withoutCursorMarker: true
        }))
      });
      var message = $form.parents('.sp-message');
      message.addClass('sp-message-updated');
      $.ajax({
        url: $form.data('route'),
        type: 'PUT',
        data: data,
        dataType: 'json'
      }).done(function (response) {
        if (response.status != 'success') {
          showFeedback(true);
          return;
        }

        // Replace message view with response (we use the message ID in case it's a note as it could be showing in
        // two places).
        message.find('.sp-message-text').html(response.data.message);
        message.find('.sp-message-text-trimmed').addClass('sp:hidden');
        message.find('.sp-message-text-original').removeClass('sp:hidden');
        message.find('.sp-message-edit-history').html(response.data.editHistory);

        // Close the edit form.
        $form.find('button.edit-button').trigger('click');
        showFeedback();
      }).fail(function () {
        showFeedback(true);
        message.removeClass('sp-message-updated');
      }).always(function () {
        always_message_handler($form);
      });
    };

    /**
     * AJAX load a large message into the view.
     *
     * @param $messageContainer
     * @param successCallback
     */
    this.loadMessage = function ($messageContainer, successCallback) {
      return App.OperatorTicketView.loadMessage($messageContainer, successCallback);
    };

    /**
     * If the browser supports, it enable the download all attachments function.
     */
    this.showDownloadAllButton = function () {
      App.OperatorTicketView.showDownloadAllButton();
    };

    /**
     * Scroll to a specific spot on the page.
     *
     * @param {int} position
     */
    this.scrollTo = function (position) {
      // Need to add all sticky messages as they stack and affect the scroll position.
      var $stickyHeight = $('.sp-alert-sticky:visible').length ? -48 : 0;
      $('.sp-alert-sticky:visible').each(function () {
        $stickyHeight += $(this).outerHeight();
      });
      $('#content').animate({
        scrollTop: position + $stickyHeight - 12
      }, 1000);
    };

    /**
     * Scroll to a message in the view.
     *
     * @param $message
     */
    this.scrollToMessage = function ($message) {
      App.TicketView.scrollToMessage($message);
    };

    /**
     * Quote the specified message into the active reply box (message or note).
     *
     * @param $messageContainer
     */
    this.quoteMessage = function ($messageContainer) {
      var message = $messageContainer.find('.sp-message-text');

      // In case it's a collapsed message, get the original text
      if (message.children('.sp-message-text-original').length) {
        message = message.children('.sp-message-text-original');
      }

      // Put the HTML in a new container
      var $currentHtml = $('<div>').append(message.html());

      // Remove any currently quoted section in that message
      $currentHtml.find('.expandable, .supportpal_quote').remove();

      // Insert into the textarea where the cursor/caret currently is, sets to start if not in focus
      instance.visibleEditor().then(function (editor) {
        editor.focus();
        editor.execCommand('mceInsertContent', false, '<blockquote>' + $currentHtml.html() + '</blockquote>');
      });
    };

    /**
     * Get the visible text area.
     *
     * @returns {JQuery|jQuery|HTMLElement|jQuery|[]}
     * @deprecated Use visibleEditor() instead.
     */
    this.visibleTextarea = function () {
      var $form = $('.ticket-reply-form form:visible');
      if ($form.length === 1) {
        return $form.find('textarea');
      }

      // Show the reply form.
      $('.sp-reply-type .sp-action[data-type="0"]').trigger('click');
      return $('#newMessage');
    };

    /**
     * Get the visible editor.
     */
    this.visibleEditor = function () {
      if ($('form.notes-form').is(':visible')) {
        return App.TicketViewForm.toggleNotesForm(true);
      }
      if ($('form.forward-form').is(':visible')) {
        return App.TicketViewForm.toggleForwardForm(true);
      }
      return App.TicketViewForm.toggleReplyForm(true);
    };

    /**
     * Add &nbsp; to empty paragraphs so they don't get hidden in HTML.
     *
     * @param {string} str
     * @returns {string}
     */
    this.normaliseMessage = function (str) {
      return SpTicket.OperatorDraftMessage.normaliseMessage(str);
    };

    /**
     * Get the drafts object.
     *
     * @returns {{newMessage: null, newNote: null}}
     */
    this.getDrafts = function () {
      return App.OperatorDraftMessage.getDrafts();
    };

    /**
     * Set a new draft.
     *
     * @param key
     * @param value
     */
    this.setDraft = function (key, value) {
      App.OperatorDraftMessage.setDraft(key, value);
    };

    /**
     * Check whether a draft is different to a given value.
     *
     * @param {string} key
     * @param {string} new_value
     * @returns {boolean}
     */
    this.draftHasChanged = function (key, new_value) {
      return App.OperatorDraftMessage.draftHasChanged(key, new_value);
    };

    /**
     * Determine whether the message draft has changed.
     *
     * @param new_value
     * @returns {boolean}
     */
    this.messageDraftHasChanged = function (new_value) {
      return this.draftHasChanged('newMessage', new_value);
    };

    /**
     * Set a new message to the user draft.
     *
     * @param message
     */
    this.setMessageDraft = function (message) {
      App.OperatorDraftMessage.setMessageDraft(message);
    };

    /**
     * Get the current message draft.
     *
     * @returns {string}
     */
    this.getMessageDraft = function () {
      return App.OperatorDraftMessage.getMessageDraft();
    };

    /**
     * Determine whether the notes has changed.
     *
     * @param new_value
     * @returns {boolean}
     */
    this.noteDraftHasChanged = function (new_value) {
      return this.draftHasChanged('newNote', new_value);
    };

    /**
     * Set a new message note draft.
     *
     * @param message
     */
    this.setNoteDraft = function (message) {
      App.OperatorDraftMessage.setNoteDraft(message);
    };

    /**
     * Get the current note draft.
     *
     * @returns {string}
     */
    this.getNoteDraft = function () {
      return App.OperatorDraftMessage.getNoteDraft();
    };

    /**
     * Determine whether the forward draft has changed.
     *
     * @param new_value
     * @returns {boolean}
     */
    this.forwardDraftHasChanged = function (new_value) {
      return this.draftHasChanged('newForward', new_value);
    };

    /**
     * Set a new forward draft.
     *
     * @param message
     */
    this.setForwardDraft = function (message) {
      App.OperatorDraftMessage.setForwardDraft(message);
    };

    /**
     * Get the current forward draft.
     *
     * @returns {string}
     */
    this.getForwardDraft = function () {
      return App.OperatorDraftMessage.getForwardDraft();
    };

    /**
     * Get if the escalations table has been loaded yet.
     *
     * @returns {boolean}
     */
    this.isEscalationsTableLoaded = function () {
      return datatablesLoaded.escalationRules;
    };

    /**
     * Refresh the escalations rules datatable if it's been loaded.
     *
     * @param {boolean} force
     */
    var updateEscalationsTableImpl = function (force) {
      force = force || false;
      var $tab = $('#tabEscalationRules');
      if ($tab.is(':empty')) {
        if ($tab.hasClass('loading')) {
          return;
        }
        $tab.on('xhr.dt', function (e, settings, data, xhr) {
          var $button = $('.sp-tabs #EscalationRules');
          if (data && data.recordsTotal > 0) {
            // Show the tab if hidden and update the count of rules
            $button.removeClass('sp:hidden');
          } else {
            // Switch to messages if we're currently on escalation rules
            if ($button.hasClass('sp-active')) {
              $('.sp-tabs #Messages').trigger('click');
            }
            // Hide the tab as no more rules exist
            $button.addClass('sp:hidden');
          }
          datatablesLoaded.escalationRules = true;
        });
        $tab.html('<i class="fa-solid fa-spinner fa-pulse"></i>').addClass('loading');
        $.get(laroute.route('ticket.operator.escalationRules.render', {
          id: ticket.parameters().ticketId
        })).done(function (response) {
          if (response.status === 'success') $tab.html(response.data);
        });
      } else {
        if (instance.isEscalationsTableLoaded() || force) {
          // Refresh the table
          $tab.find('.dataTable').dataTable().api().ajax.reload();
        }
      }
    };
    var updateEscalationsTableDebounceTimer = null;
    this.updateEscalationsTable = function (force) {
      // If force is true, clear any pending debounced call and execute immediately
      if (force) {
        if (updateEscalationsTableDebounceTimer) {
          clearTimeout(updateEscalationsTableDebounceTimer);
          updateEscalationsTableDebounceTimer = null;
        }
        updateEscalationsTableImpl(true);
        return;
      }

      // Debounce regular calls to avoid multiple rapid AJAX requests
      if (updateEscalationsTableDebounceTimer) {
        clearTimeout(updateEscalationsTableDebounceTimer);
      }
      updateEscalationsTableDebounceTimer = setTimeout(function () {
        updateEscalationsTableDebounceTimer = null;
        updateEscalationsTableImpl(false);
      }, 500);
    };

    /**
     * Check whether a message with the ID exists.
     *
     * @param id
     * @returns {boolean}
     */
    this.getMessage = function (id) {
      return App.OperatorTicketView.getMessage(id);
    };

    /**
     * Whether the message is displayed at the top are inline.
     *
     * @param $message
     * @returns {string}
     */
    this.getMessagePosition = function ($message) {
      return App.OperatorTicketView.getMessagePosition($message);
    };

    /**
     * Get message ID for Copy Link functionality.
     *
     * @param $message
     * @returns {string}
     */
    this.getId = function ($message) {
      return App.OperatorTicketView.getId($message);
    };

    /**
     * Forward all messages from the given one.
     *
     * @param $message
     */
    this.forwardFrom = function ($message) {
      Swal.showLoading();

      // Load all collapsed message sections first
      App.TicketView.loadAllCollapsedSections().always(function () {
        // Fetch the list of messages from this one based on the reply order, we always want latest first
        // like you would get in an email client.
        var $messages;
        if (parameters.replyOrder === 'ASC') {
          $messages = $message.nextUntil('#tabMessages', '.sp-message:not(.sp-note, .sp-forward)').addBack().reverse();
        } else {
          $messages = $message.prevUntil('#tabMessages', '.sp-message:not(.sp-note, .sp-forward)').addBack();
        }
        instance.forward($messages.filter('[data-type^="message_reply"]'));
      });
    };

    /**
     * Populate editor with the specified messages to forward.
     *
     * @param $messages
     */
    this.forward = function ($messages) {
      // Lock the interface and show a waiting spinner (this may take a while on a large ticket).
      Swal.fire({
        allowOutsideClick: false,
        focusConfirm: false,
        focusDeny: false,
        focusCancel: false,
        returnFocus: false
      });
      Swal.showLoading();

      // Switch to Forward tab.
      App.TicketViewForm.toggleForwardForm(true).then(function (editor) {
        // Delete any attachments currently tied to the form.
        var deferred = [];
        $('.forward-form .sp-attached-files li:not(.sp\\:hidden) .sp-delete-attachment').each(function (index, element) {
          deferred.push(parameters.forwardFileUpload.deleteNewFile(element, true));
        });

        // Load any messages that need to be AJAX loaded.
        $messages.each(function (index, message) {
          deferred.push(instance.loadMessage($(message)));
        });

        // Can't pass a literal array, so use apply.
        $.when.apply($, deferred).then(function () {
          // Grab the text of all prior messages (excluding notes).
          var subject = $(document).find('.sp-ticket-subject').text().trim(),
            messages = [],
            attachments = [],
            failed_attachments = [];
          var departmentEmail = $('select[name="department_email"] option:selected').text();
          departmentEmail = departmentEmail.slice(departmentEmail.lastIndexOf('<') + 1, -1);
          $messages.each(function (index, message) {
            var $message = $(message),
              message_attachments = [];

            // Message has attachments.
            $message.find('ul.sp-attachments li[data-filename]').each(function (index, attachment) {
              var $attachment = $(attachment),
                size = $attachment.find('.sp-delete-attachment').data('size'),
                filename = $attachment.find('.sp-attachment-name').data('truncate');

              // If we've gone above the cumulative file size, don't attach any more.
              parameters.forwardFileUpload.incrementTotalUploadedFileSize(size);
              if (parameters.forwardFileUpload.totalUploadedFileSize() > parameters.forwardFileUpload.cumulativeMaxFileSize) {
                parameters.forwardFileUpload.decrementTotalUploadedFileSize(size);
                failed_attachments.push(filename);
              } else {
                attachments.push({
                  hash: $attachment.find('.sp-delete-attachment').data('hash'),
                  filename: filename,
                  size: size
                });
                message_attachments.push(filename);
              }
            });
            messages.push('<strong>' + Lang.get('ticket.from') + ':</strong> ' + he.encode($message.find('.sp-name').html().trim()) + '&nbsp;&lt;' + he.encode($message.find('.sp-name').data('email') || departmentEmail) + '&gt;<br />' + '<strong>' + Lang.get('customfield.date') + ':</strong> ' + he.encode($message.find('time').data('date')) + '<br />' + '<strong>' + Lang.get('ticket.subject') + ':</strong> ' + he.encode(subject) + '<br />' + (message_attachments.length > 0 ? '<strong>' + Lang.choice('general.attachment', 2) + ':</strong> ' + he.encode(message_attachments.join(', ')) + '<br />' : '') + '<br />' + $message.find('.sp-message-text .sp-message-text-original').html().trim());
          });

          // Make forwarded message.
          var message = parameters.replyTemplate + '<br /><br />' + '<div class="expandable"></div>' + '<div class="supportpal_quote">' + '<span>' + Lang.get('ticket.forwarded_message') + '</span><br />' + messages.join('<br /><br />') + '</div>';

          // Set attachments.
          for (var i = 0; i < attachments.length; i++) {
            var filename = attachments[i].filename,
              hash = attachments[i].hash,
              $item = parameters.forwardFileUpload.addFile(filename, attachments[i].size);
            parameters.forwardFileUpload.registerFile($item, filename, hash);
          }

          // Set content on a delay, as for some reason sometimes tinymce wipes the content (some race condition).
          editor.setContent(message);
          editor.focus();

          // Update draft message variable so it doesn't save a draft automatically
          instance.setForwardDraft(editor.getContent({
            withoutCursorMarker: true
          }));

          // Show an alert of which attachments we failed to attach.
          if (failed_attachments.length > 0) {
            Swal.fire({
              title: Lang.get('messages.failed_attachments'),
              html: failed_attachments.map(function (name) {
                return he.encode(String(name));
              }).join(', ') + '<br /><br />' + Lang.get('core.attachment_limit_reached', {
                size: parameters.forwardFileUpload.cumulativeMaxFileSize.fileSize()
              }),
              icon: 'info'
            });
          } else {
            Swal.close();
          }
        });
      });
    };

    /**
     * Load attachment previews within message div if needed.
     *
     * @param $message
     */
    this.loadAttachmentPreviews = function ($message) {
      App.attachments.loadPreviews($message.find('.sp-attachments'));
    };

    /**
     * Highlight ticket mentions.
     *
     * @param $message
     */
    this.highlightUserMentions = function ($message) {
      $message.find('.sp-editor-content .sp-mention:not(.sp-current-user)').each(function () {
        if ($(this).attr('value') === instance.parameters().authUserId) {
          $(this).addClass('sp-current-user');
        }
      });
    };

    /**
     * Default editor config.
     *
     * @returns {Object}
     */
    this.defaultEditorConfig = function () {
      var plugins = $.fn.editor.defaults.plugins.concat(['mentions', 'cannedresponses', 'autosavecursor']),
        toolbar = $.fn.editor.defaults.toolbar + ' | cannedresponses';
      if (parameters.selfservice) {
        plugins.push('selfservice');
        toolbar += ' selfservice';
      }
      return $.fn.editor.withImages({
        plugins: plugins,
        toolbar: toolbar,
        toolbar_sticky: true,
        ui_mode: 'split',
        // Statusbar settings.
        statusbar: false,
        // Plugin settings.
        ticketId: this.parameters().ticketId,
        userId: this.parameters().userId,
        brandId: this.parameters().brandId,
        departmentId: this.parameters().departmentId,
        excludeInternalArticles: this.parameters().excludeInternalArticles || false,
        // Callback after editor is rendered
        init_instance_callback: function (editor) {
          // Add sticky toolbar class when quick actions exist
          if ($('.sp-quick-actions').length) {
            $(editor.getContainer()).find('.tox-editor-header').addClass('sp-with-quick-actions');
          }
        }
      });
    };

    /**
     * Default selectize plugin list.
     *
     * @returns {string[]}
     */
    this.defaultSelectizePlugins = function () {
      return selectizePlugins;
    };

    /**
     * Register CC selectize on the reply form.
     *
     * @returns {*|jQuery}
     */
    this.ccSelectize = function () {
      if (this.$ccSelectize) {
        return this.$ccSelectize;
      }
      var params = $.extend({}, emailSelectizeConfig(selectizePlugins), {
        render: {
          item: function (item, escape) {
            return '<div class="item' + (item.unremovable ? ' unremovable' : '') + '">' + escape(item.value) + '</div>';
          },
          option: function (item, escape) {
            // pollReplies doesn't return full user attributes.
            if (!item.email) {
              return '<div>' + escape(item.value) + '</div>';
            }
            return '<div>' + '<img class="sp-avatar sp:max-w-5" src="' + escape(item.avatar_url) + '" /> &nbsp;' + escape(item.formatted_name) + (item.organisation ? ' (' + escape(item.organisation || '') + ')' : '') + (item.email ? '<br /><span class="sp-description">' + escape(item.email || '') + '</span>' : '') + '</div>';
          }
        },
        load: function (query, callback) {
          if (!query.length) return callback();

          // Search for users
          $.get(laroute.route('user.operator.search'), {
            brand_id: parameters.brandId,
            q: query
          }).done(function (res) {
            // Remove user from list if included.
            res.data = res.data.filter(function (user) {
              return user.id != parameters.userId;
            }).map(function (value) {
              // Add needed info for search and selected item to work.
              value.value = value.email;
              value.text = value.firstname + ' ' + value.lastname + ' <' + value.email + '>';
              return value;
            });
            callback(res.data);
          }).fail(function () {
            callback();
          });
        },
        onChange: function (input) {
          var self = this;
          if (!input) {
            // In case of removing all emails
            input = [];
          }

          // Detach and re-attach the list of CC addresses
          $.post(laroute.route('ticket.operator.ticket.updateCc', {
            id: parameters.ticketId
          }), {
            'cc': input
          }).done(function (data) {
            if (data.status == 'success') {
              $('.sp-ticket-update.sp-alert-success').show(500).delay(5000).hide(500);
              return;
            }

            // Else, an error occurred
            $('.sp-ticket-update.sp-alert-error').show(500).delay(5000).hide(500);
          }).fail(function (data) {
            $('.sp-ticket-update.sp-alert-error').show(500).delay(5000).hide(500);
          });

          // Update the recipients section.
          instance.updateRecipientsOptions(self);
        },
        onDelete: function (input) {
          var self = this;
          $.each(input, function (key, value) {
            // Delete any items selected that don't have a 'unremovable' class.
            if (!$('.cc-emails div[data-value="' + value + '"]').hasClass('unremovable')) {
              self.removeItem(value);
              self.removeOption(value);
            }
          });

          // Update the recipients section.
          instance.updateRecipientsOptions(self);

          // We handle the deletions above, no need to carry on with deleteSelect()
          return false;
        }
      });
      this.$ccSelectize = $('.message-form select[name="cc[]"]').selectize(params);
    };

    /**
     * Update the recipients options and text based on the current CC selectize values.
     *
     * @param {Selectize} selectizeInstance
     */
    this.updateRecipientsOptions = function (selectizeInstance) {
      // Show/hide reply all option depending how many CC emails there are.
      $('.message-form .recipients .reply-all').toggle(selectizeInstance.getValue().length > 0);
      instance.updateRecipientsSummary($('.message-form .recipients'));
    };

    /**
     * Get the value(s) to show for a summary item: an array of addresses for the recipient
     * (To/Cc/Bcc) fields, or a plain string for the from/subject fields. Recipient fields
     * return an empty array and the others an empty string when there's nothing to show.
     *
     * @param {jQuery} $recipients
     * @param {jQuery} $item
     * @returns {string|string[]}
     */
    var summaryItemData = function ($recipients, $item) {
      var select = $recipients.find($item.data('source'))[0];
      if (!select) {
        return '';
      }

      // The subject field is just an input.
      if ($item.hasClass('sp-summary-subject')) {
        return $(select).val().trim();
      }

      // The from field only ever holds a single option, of which we show just the email address.
      if ($item.hasClass('sp-summary-from')) {
        var text = $(select).find('option:selected').text().trim(),
          address = text.match(/<([^>]+)>/);
        return address ? address[1] : text;
      }
      return [].concat(select.selectize ? select.selectize.getValue() : $(select).val() || []);
    };

    /**
     * Truncate a list of recipients to the first `visible` addresses followed by a count of the
     * rest, e.g. "a@b.com, c@d.com, and 2 others". Mirrors EmailLog::truncateRecipients() in PHP.
     *
     * @param {string[]} recipients
     * @param {number} visible
     * @returns {string}
     */
    var truncateRecipients = function (recipients, visible) {
      // Remove case-insensitive duplicates, keeping the first occurrence of each address.
      var seen = {},
        unique = [];
      $.each(recipients, function (index, recipient) {
        var key = String(recipient).toLowerCase();
        if (!seen.hasOwnProperty(key)) {
          seen[key] = true;
          unique.push(recipient);
        }
      });
      visible = Math.max(1, visible);
      var summary = unique.slice(0, visible).join(', ');

      // If there are more addresses than we're showing, say how many others there are.
      if (unique.length > visible) {
        var others = unique.length - visible;
        summary += ', ' + Lang.choice('core.and_number_others', others, {
          number: others
        });
      }
      return summary;
    };

    /**
     * Update the summary shown in place of the collapsed recipients fields, e.g.
     * "Cc: john@example.com, and 2 others, From: support@example.com".
     *
     * Recipient lists are truncated with truncateRecipients() so the summary stays on a single
     * line: the number of visible addresses grows to fill the available width and shrinks again
     * as the window (and therefore the summary) gets narrower.
     *
     * @param {jQuery} $recipients
     */
    this.updateRecipientsSummary = function ($recipients) {
      var $summary = $recipients.find('.sp-recipients-summary'),
        summaryEl = $summary[0];
      if (!summaryEl) {
        return;
      }

      // Read each visible item's label and value up front so rendering is a cheap loop.
      var items = [];
      $summary.find('.sp-summary-item').not('.sp\\:hidden').each(function () {
        var $item = $(this);
        items.push({
          $item: $item,
          label: $item.data('label'),
          data: summaryItemData($recipients, $item)
        });
      });

      // Render every item, truncating each recipient list to `visible` addresses.
      var render = function (visible) {
        $.each(items, function (index, item) {
          var text = '';
          if (Array.isArray(item.data)) {
            if (item.data.length) {
              text = item.label + ': ' + truncateRecipients(item.data, visible);
            }
          } else if (item.data !== '') {
            text = item.label + ': ' + item.data;
          }
          item.$item.text(text);
        });
      };

      // The largest recipient list caps how many addresses we could ever show per field.
      var maxVisible = 1;
      $.each(items, function (index, item) {
        if (Array.isArray(item.data) && item.data.length > maxVisible) {
          maxVisible = item.data.length;
        }
      });

      // We can only size against the available width while the summary is on-screen; fall back
      // to a fixed number of recipients (matching the PHP default) when it's hidden.
      if (!$summary.is(':visible')) {
        render(2);
        return;
      }

      // Show a single recipient per list, then grow while the summary still fits on one line.
      var visible = 1;
      render(visible);
      while (visible < maxVisible) {
        render(visible + 1);
        if (summaryEl.scrollWidth > summaryEl.clientWidth + 1) {
          render(visible);
          break;
        }
        visible++;
      }
    };

    /**
     * Register ticket message jQuery events.
     */
    this.registerMessageEvents = function () {
      $(document).on('click', '.sp-pinned-message', function () {
        const hash = App.OperatorTicketView.getMessageHash($(this));
        instance.scrollToMessage(hash);
      })

      // Handle message actions button to show dropdown.
      .on('click', '.sp-message .sp-dropdown-container .sp-action', function (e) {
        var $message = $(this).parents('.sp-message');

        // Open message if it's currently not open, but this won't open the dropdown (need to click again).
        if ($message.hasClass('sp-message-collapsed')) {
          $message.trigger('click');
        }

        // We need to stop the propagation so the dropdown doesn't close itself.
        e.stopPropagation();
      })

      // Message header actions
      //
      // Pin/unpin message.
      .on('click', '.pin-message, .unpin-message', function (event) {
        event.stopPropagation();
        Swal.showLoading();
        const $this = $(this),
          $message = $this.parents('.sp-message');
        $.post($this.data('href')).done(function (response) {
          $message.find('.pin-message, .unpin-message').toggleClass('sp:hidden');
          if (response.data.pinned === null) {
            $('.sp-pinned-message[data-id="' + $message.data('id') + '"]').remove();
          } else {
            $('.sp-pinned-messages').append(response.data.pinned);

            // Sort messages into right order.
            const $messages = $('.sp-pinned-message').get().sort(function (a, b) {
              if (parameters.replyOrder == 'ASC') {
                return $(a).data('id') - $(b).data('id');
              }
              return $(b).data('id') - $(a).data('id');
            });
            $('.sp-pinned-message').remove();
            $('.sp-pinned-messages').append($messages);
          }
        }).always(() => Swal.close());
      })

      // Quote a message.
      .on('click', '.quote-message', function (event) {
        // Don't expand or collapse message
        event.stopPropagation();

        // Get the message container.
        var $message = $(this).parents('.sp-message'),
          callback = function () {
            instance.quoteMessage($message);
          };
        instance.loadMessage($message, callback);
      })

      // Toggle edit form
      .on('click', '.edit-button', function (event) {
        var $message = $(this).parents('.sp-message');

        // Don't collapse message if it's currently open
        if ($message.hasClass('sp-message-collapsible')) {
          event.stopPropagation();
        }
        if ($message.find('.sp-message-text .sp-message-text-original').hasClass('sp-message-text-clipped')) {
          // Message is too big, so load the "View entire message" window.
          var url = $message.find('.sp-message-text .sp-message-text-original a.supportpal_clipped_vem').prop('href');
          window.open(url + '?edit=true');
        } else {
          // Toggle the views. It will show a loading icon if it hasn't been loaded before.
          $message.find('.sp-message-text, .sp-message-text-edit').toggleClass('sp:hidden');
          var $editView = $message.find('.sp-message-text-edit');

          // If the edit message view is now visible and it hasn't already been loaded, we need
          // to AJAX load the edit view.
          if ($editView.is(':visible') && !$editView.hasClass('sp-loaded')) {
            $.get(laroute.route('ticket.operator.message.edit', {
              id: $message.data('id')
            })).then(function (response) {
              if (response.status == 'success') {
                // Replace the view and add a loaded class.
                $editView.addClass('sp-loaded').html(response.data.view);

                // Initialise editor.
                $message.find('form.edit textarea').editor(instance.defaultEditorConfig());

                // Focus the editor.
                $message.find('textarea:not(.CodeMirror textarea)').eq(0).editor('editor.startFocus');
              } else {
                // Switch back to the message view.
                $message.find('.sp-message-text, .sp-message-text-edit').toggle();

                // Show error message.
                $('.sp-message-update').show(500).delay(5000).hide(500);
              }
            }).fail(function () {
              // Switch back to the message view.
              $message.find('.sp-message-text, .sp-message-text-edit').toggle();

              // Show error message.
              $('.sp-message-update').show(500).delay(5000).hide(500);
            });
          }
        }
      })

      // Copy link to message.
      .on('click', '.link-message', function (event) {
        var $message = $(this).parents('.sp-message'),
          id = App.OperatorTicketView.getMessageHash($message),
          url = laroute.route('ticket.operator.ticket.show', {
            'view': parameters.ticketId
          }) + '#' + id;

        // Don't expand or collapse message, but close dropdown
        event.stopPropagation();

        // Update URL (and don't jump to top)
        var scrollmem = $('#content').scrollTop();
        window.location.hash = id;
        $('#content').scrollTop(scrollmem);

        // Scroll to message
        instance.scrollToMessage($message);

        // Copy URL
        var $temp = $("<input>");
        $('body').append($temp);
        $temp.val(url).trigger('select');
        document.execCommand('copy');
        $temp.remove();
      })

      // Forward this message.
      .on('click', 'a.forward-message', function (event) {
        // Don't collapse or expand message
        event.stopPropagation();
        event.preventDefault();
        instance.forward($(this).parents('.sp-message'));
      })

      // Forward ticket from here.
      .on('click', 'a.forward-from-here', function (event) {
        // Don't collapse or expand message
        event.stopPropagation();
        event.preventDefault();
        instance.forwardFrom($(this).parents('.sp-message'));
      })

      // Create linked ticket.
      .on('click', '.link-ticket', function (event) {
        // Don't collapse or expand message
        event.stopPropagation();
        event.preventDefault();

        // Go to link.
        window.location.href = $(this).data('href');
      })

      // Delete ticket message
      .on('click', '.delete-confirm', function (event) {
        // Don't collapse or expand message
        event.stopPropagation();
        var messageId = $(this).data('id');

        // Show the alert
        new deleteAlert({
          ajax: {
            url: $(this).data('route')
          }
        }).fireDefault(Lang.choice('general.message', 1)).then(function (result) {
          if (result.value) {
            $('.sp-ticket-update.sp-alert-success').show(500).delay(5000).hide(500);

            // Remove message from view
            $('.sp-message[data-id="' + messageId + '"], .sp-pinned-message[data-id="' + messageId + '"]').remove();
            if (result.value.data.is_trashed) {
              // We use replace() here as we don't want them to click back to ticket.
              window.location.replace(parameters.ticketGridUrl);
            }
            if (!$('.sp-note').length) {
              // No more notes, hide the notes area if it's at the top
              $('.notes-header, .sp-messages-container[data-position="top"]').addClass('sp:hidden');
            }
          }
        });
      });
    };

    /**
     * Get the current parameters.
     *
     * @returns {Object}
     */
    this.parameters = function () {
      return parameters;
    };

    /**
     * Set a parameter.
     *
     * @param key
     * @param value
     */
    this.setParameter = function (key, value) {
      parameters[key] = value;
    };

    // Merge defaults with user provided parameters.
    parameters = $.extend(true, defaults, parameters);

    // Validate parameters.
    var required = ['ticketId', 'userId', 'authUserId', 'brandId', 'notesPosition', 'replyOrder', 'ticketGridUrl'];
    for (var i = 0; i < required.length; i++) {
      if (parameters[required[i]] === null) {
        void 0;
      }
    }

    // Constructor.
    var instance = this;
    $(document).ready(function () {
      instance.registerMessageEvents();
    });
  }
  App.extend('ticket', Ticket);
})($, window, document);