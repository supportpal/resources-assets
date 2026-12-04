$(function () {
  "use strict";

  var $messageBox = $('#js-message-box');

  /**
   * @param {boolean} success
   * @param {string} message
   */
  function showMessage(success, message) {
    $messageBox.stop(true, true).removeClass('sp:hidden sp-alert-success sp-alert-error').addClass(success ? 'sp-alert-success' : 'sp-alert-error').text(message).show();
    if (success) {
      $messageBox.delay(5000).hide(500);
    }
  }
  function refreshTable() {
    $('.dataTable').dataTable().api().ajax.reload(null, false);
  }
  $(document.body).on('click', '.sp-addon-action', function (e) {
    e.preventDefault();

    // Disable all of the add-on's buttons while the request is in progress.
    var $buttons = $(this).closest('tr').find('button');
    $buttons.prop('disabled', true);
    $.ajax({
      url: $(this).data('route'),
      type: 'POST',
      dataType: 'json'
    }).done(function (response) {
      showMessage(response.status === 'success', response.message);
    }).fail(function () {
      showMessage(false, Lang.get('messages.general_error'));
    }).always(function () {
      $buttons.prop('disabled', false);
      refreshTable();
    });
  });
});