(function() {
      var currentInterval = 'month';
      var monthlyBtn = document.getElementById('billing-monthly-btn');
      var annualBtn = document.getElementById('billing-annual-btn');
      var p1 = document.getElementById('price-tier1');
      var p2 = document.getElementById('price-tier2');
      var p3 = document.getElementById('price-tier3');
      var m1 = p1 ? p1.innerHTML : '', m2 = p2 ? p2.innerHTML : '', m3 = p3 ? p3.innerHTML : '';

      function updateCycle(interval) {
        currentInterval = interval;
        if (interval === 'year') {
          monthlyBtn.style.background = 'transparent';
          monthlyBtn.style.color = 'var(--body)';
          monthlyBtn.style.fontWeight = '500';
          annualBtn.style.background = 'var(--teal)';
          annualBtn.style.color = '#ffffff';
          annualBtn.style.fontWeight = '600';

          if (p1) p1.innerHTML = '$300 <span class="price-cycle" style="font-size:15px;font-weight:500;opacity:.75">+ GST / year ($25/mo)</span>';
          if (p2) p2.innerHTML = '$600 <span class="price-cycle" style="font-size:15px;font-weight:500;opacity:.75">+ GST / year ($50/mo)</span>';
          if (p3) p3.innerHTML = '$2,400 <span class="price-cycle" style="font-size:15px;font-weight:500;opacity:.8">+ GST / year ($200/mo)</span>';
        } else {
          monthlyBtn.style.background = 'var(--teal)';
          monthlyBtn.style.color = '#ffffff';
          monthlyBtn.style.fontWeight = '600';
          annualBtn.style.background = 'transparent';
          annualBtn.style.color = 'var(--body)';
          annualBtn.style.fontWeight = '500';

          // Restore the monthly markup captured on load
          if (p1) p1.innerHTML = m1;
          if (p2) p2.innerHTML = m2;
          if (p3) p3.innerHTML = m3;
        }
        // Replay the price-swap animation (styles.css)
        [p1, p2, p3].forEach(function(el) {
          if (!el) return;
          el.classList.remove('price-swap');
          void el.offsetWidth;
          el.classList.add('price-swap');
        });
      }

      if (monthlyBtn && annualBtn) {
        monthlyBtn.addEventListener('click', function() { updateCycle('month'); });
        annualBtn.addEventListener('click', function() { updateCycle('year'); });
      }

      document.querySelectorAll('.stripe-btn').forEach(function(btn) {
        btn.addEventListener('click', async function() {
          var tier = btn.getAttribute('data-tier');
          var oldText = btn.textContent;
          btn.disabled = true;
          btn.textContent = 'Opening checkout...';

          try {
            var res = await fetch('https://sign.sendandsign.online/api/billing/create-checkout-session', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ tier: tier, interval: currentInterval })
            });
            var data = await res.json();
            if (data.url) {
              window.location.href = data.url;
            } else {
              alert(data.error || 'Failed creating checkout session.');
              btn.disabled = false;
              btn.textContent = oldText;
            }
          } catch (err) {
            alert('Unable to connect to payment server. Please try again.');
            btn.disabled = false;
            btn.textContent = oldText;
          }
        });
      });
    })();
