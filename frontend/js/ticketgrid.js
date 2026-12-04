(function ($) {
  /**
   * Comma separated list of the selected values in a select filter.
   */
  function selectedValues(selector) {
    return ($(selector).val() || []).join(',');
  }

  /**
   * Whether any filter other than the status tab is applied.
   */
  function hasFilters() {
    return $('#filter_search').val() !== '' || $('select.sp-filter-select').filter(function () {
      return ($(this).val() || []).length > 0;
    }).length > 0 || $('.sp-filter-datepicker').filter(function () {
      return this.value !== '';
    }).length > 0;
  }

  // Send the state of the filters with each request. It's bound before the table is initialised, so that it also
  // applies to the first request.
  $(document).on('preXhr.dt', '#ticketGridTable', function (e, settings, data) {
    data.search = {
      value: $('#filter_search').val()
    };
    data.tab = $('.sp-status-tabs li.sp-active').attr('data-status');
    data.department = selectedValues('#filter_department');
    data.priority = selectedValues('#filter_priority');
    data.status = selectedValues('#filter_status');
    $('.sp-filter-datepicker').each(function () {
      var name = $(this).attr('data-name'),
        start = $(this).attr('data-start'),
        end = $(this).attr('data-end');
      if (start) {
        data[name + '_start'] = start;
      }
      if (end) {
        data[name + '_end'] = end;
      }
    });
  });

  // Show a link to clear the filters beside the number of tickets that match them, and in the filters area.
  $(document).on('draw.dt', '#ticketGridTable', function () {
    var $info = $('#ticketGridTable_info');
    $info.find('.sp-clear-filters').remove();
    $('.sp-more-filters .sp-clear-filters').toggleClass('sp:hidden', !hasFilters());
    if (hasFilters()) {
      $info.append(' &middot; ', $('<a>', {
        href: '#',
        class: 'sp-clear-filters',
        text: $('.sp-more-filters .sp-clear-filters').text()
      }));
    }
  });
  $(function () {
    function reload() {
      updateClearButtons();
      $('#ticketGridTable').DataTable().ajax.reload();
    }

    /**
     * Only show the clear button of a filter that has a value.
     */
    function updateClearButtons() {
      $('.sp-more-filters .sp-filter-clear').each(function () {
        var $filter = $(this).siblings('input, select'),
          isSelect = $filter.is('select'),
          active = isSelect ? $filter[0].selectize.items.length > 0 : $filter.val() !== '';
        $(this).toggleClass('sp:hidden', !active);

        // Join the filter to its clear button.
        $(isSelect ? $filter[0].selectize.control : $filter).toggleClass('sp:rounded-e-none', active);
      });

      // The clear button takes up some of the width.
      $('select.sp-filter-select').each(function () {
        fitItems.call(this.selectize);
      });
    }

    /**
     * Renders a priority with its colour, as shown in the grid.
     */
    function renderPriority(item, escape) {
      return '<div><span class="sp:inline-block sp:size-2 sp:me-1.5 sp:rounded-xs" style="background-color: ' + escape(item.colour) + ';"></span>' + escape(item.text) + '</div>';
    }

    /**
     * Renders a status as a badge, as shown in the grid.
     */
    function renderStatus(item, escape) {
      return '<div><span class="sp-badge" style="background-color: ' + escape(item.colour) + '; color: ' + escape(item.colour_text) + ';">' + escape(item.text) + '</span></div>';
    }
    var renderers = {
      filter_priority: {
        option: renderPriority,
        item: renderPriority
      },
      filter_status: {
        option: renderStatus,
        item: renderStatus
      }
    };

    /**
     * Widen the filter to fit the selected items on one line, rather than wrapping them onto more lines. They
     * only wrap once the filter is as wide as the row.
     */
    function fitItems() {
      var control = this.control;
      $(control).css({
        width: 'max-content',
        maxWidth: 'none'
      });
      // Include the clear button beside it, when it's shown.
      var width = Math.ceil(control.getBoundingClientRect().width) + ($(this.wrapper).siblings('.sp-filter-clear').not('.sp\\:hidden').outerWidth() || 0);
      $(control).css({
        width: '',
        maxWidth: ''
      });
      this.wrapper.parentNode.parentNode.style.minWidth = 'min(' + width + 'px, 100%)';
    }
    $('select.sp-filter-select').each(function () {
      $(this).selectize({
        plugins: ['remove_button'],
        // Fit the width of the filter, rather than the minimum width of a control.
        controlClass: 'ts-control sp:min-w-0',
        maxItems: null,
        render: renderers[this.id] || {},
        onInitialize: function () {
          fitItems.call(this);
          this.on('item_add item_remove clear', fitItems);
        }
      });
    });

    /**
     * Clear date range filters, including the range selected in their picker, which goes back to today as it
     * starts without a range.
     */
    function clearDates($filters) {
      $filters.val('').attr('data-start', '').attr('data-end', '').each(function () {
        var picker = $(this).data('daterangepicker');
        picker.setStartDate(moment().startOf('day'));
        picker.setEndDate(moment().endOf('day'));
      });
    }

    // Date range filters.
    $('.sp-filter-datepicker').each(function () {
      var $filter = $(this),
        start = $filter.attr('data-start'),
        end = $filter.attr('data-end'),
        options = {
          autoUpdateInput: false
        };
      if (start && end) {
        options.startDate = start;
        options.endDate = end;
      }
      $filter.daterangepicker(options);
      $filter.on('apply.daterangepicker', function (e, picker) {
        $filter.attr('data-start', picker.startDate.formatSupportPal()).attr('data-end', picker.endDate.formatSupportPal()).val(picker.startDate.formatSupportPal() + Lang.get('general.range_separator') + picker.endDate.formatSupportPal());
        reload();
      });
    });

    /**
     * Only offer the statuses in the selected tab. The resolved tab only has the resolved status, so the filter is
     * hidden, and the unresolved tab has every status but that one.
     */
    var $statusFilter = $('.sp-status-filter'),
      statusSelect = $('#filter_status')[0].selectize,
      resolvedStatus = $statusFilter.attr('data-resolved-status'),
      resolvedOption = statusSelect.options[resolvedStatus];
    function updateStatusFilter() {
      var tab = String($('.sp-status-tabs li.sp-active').attr('data-status'));
      $statusFilter.toggleClass('sp:hidden', tab === $statusFilter.attr('data-resolved'));
      if (tab === $statusFilter.attr('data-resolved')) {
        statusSelect.clear(true);
      }
      if (tab === $statusFilter.attr('data-unresolved')) {
        statusSelect.removeOption(resolvedStatus, true);
      } else if (resolvedOption && !statusSelect.options[resolvedStatus]) {
        statusSelect.addOption(resolvedOption);
      }
    }
    updateStatusFilter();
    updateClearButtons();

    // Status tabs.
    $(document).on('click', '.sp-status-tabs li', function (e) {
      e.preventDefault();
      updateStatusFilter();
      reload();
    });

    // Text filters.
    var timeout;
    $('#filter_search').on('input', function () {
      clearTimeout(timeout);
      timeout = setTimeout(reload, 500);
    });
    // Typing in the search reloads the grid, so don't also submit it.
    $('.sp-ticket-search').on('submit', function (e) {
      e.preventDefault();
    });

    // Select filters.
    $('select.sp-filter-select').on('change', reload);

    // Toggle show/hide of the filters.
    $('.sp-filter-toggle').on('click', function () {
      var open = !$('.sp-more-filters').toggleClass('sp:hidden').hasClass('sp:hidden');
      $(this).attr('aria-expanded', open ? 'true' : 'false').toggleClass('sp:bg-tertiary', open);

      // The selected items can't be measured while the filters are hidden.
      updateClearButtons();
    });

    // Clear a single filter.
    $('.sp-more-filters').on('click', '.sp-filter-clear', function () {
      var $filter = $(this).siblings('input, select');
      if ($filter.is('select')) {
        // Reloads the grid when it changes.
        $filter[0].selectize.clear();
        return;
      }
      $filter.val('');
      clearDates($filter.filter('.sp-filter-datepicker'));
      reload();
    });

    // Reset all filters except the status tab.
    $(document).on('click', '.sp-clear-filters', function (e) {
      e.preventDefault();
      $('#filter_search').val('');
      $('select.sp-filter-select').each(function () {
        this.selectize.clear(true);
      });
      clearDates($('.sp-filter-datepicker'));
      reload();
    });
  });
})(jQuery);