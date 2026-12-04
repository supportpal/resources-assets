;
(function ($, document, m) {
  /**
   * Update the Date filter element text to show the start and end date.
   */
  function updateDatePickerText($filter, startDate, endDate) {
    var text = startDate.formatSupportPal() + Lang.get('general.range_separator') + endDate.formatSupportPal();
    $filter.find('.sp-filter-datepicker-text').text(text);
  }

  /**
   * Get the DataTable element it was initialised on e.g. $('#...').dataTable({ options })
   *
   * @returns {jQuery}
   */
  function dataTable() {
    return $('#' + $('.sp-dataTable:first').attr('id'));
  }
  $(function () {
    $('.sp-filter-datepicker').each(function () {
      var $filter = $(this),
        columnIndex = $(this).data('column') || 0,
        startDate,
        endDate,
        isActive = $filter.data('active') !== 0,
        options = {};
      if (isActive) {
        startDate = m().subtract(29, 'days');
        endDate = m().endOf('day');
        updateDatePickerText($filter, startDate, endDate);
        options = {
          startDate: startDate,
          endDate: endDate
        };
      }

      // Initialise the date picker.
      $filter.daterangepicker(options);

      // Add date range filters to DataTable requests.
      dataTable().on('preXhr.dt', function (e, settings, data) {
        if (!startDate && !endDate) {
          return;
        }
        data['sSearch_' + columnIndex + '_start'] = startDate.formatSupportPal();
        data['sSearch_' + columnIndex + '_end'] = endDate.formatSupportPal();
      });

      // Handle updating date range picker.
      $filter.on('apply.daterangepicker', function (e, picker) {
        startDate = picker.startDate;
        endDate = picker.endDate;
        updateDatePickerText($filter, startDate, endDate);
        $filter.addClass('sp-filter-active');
        dataTable().dataTable().api().ajax.reload();
      });

      // Optional filters can be cleared.
      if (!isActive) {
        var picker = $filter.data('daterangepicker'),
          defaultText = $filter.find('.sp-filter-datepicker-text').text(),
          clear = function () {
            startDate = endDate = undefined;
            picker.setStartDate(m());
            picker.setEndDate(m());
            $filter.removeClass('sp-filter-active').find('.sp-filter-datepicker-text').text(defaultText);
            dataTable().dataTable().api().ajax.reload();
          };

        // Only show the picker's clear (cancel) button, and only when there's something to clear.
        picker.container.find('.applyBtn').hide();
        $filter.on('show.daterangepicker', function () {
          picker.container.toggleClass('auto-apply', !startDate);
        });
        $filter.on('cancel.daterangepicker', clear);

        // There's only room for a reset button when in the filter results.
        if ($filter.closest('.sp-filter-results').length) {
          $('<button>', {
            type: 'button',
            'class': 'yadcf-filter-reset-button',
            title: Lang.get('general.clear')
          }).insertAfter($filter).on('click', clear);
        }
      }
    });
  });
})($, document, moment);