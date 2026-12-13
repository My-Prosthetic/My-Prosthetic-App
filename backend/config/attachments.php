<?php

return [

    'max_size_mb' => (int) env('ATTACHMENT_MAX_SIZE_MB', 100),

    'rate_limit' => (int) env('ATTACHMENT_RATE_LIMIT', 30),

];
