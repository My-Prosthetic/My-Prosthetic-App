<?php

namespace App\Http\Controllers;

use App\Enums\AttachmentStatus;
use App\Http\Requests\StoreAttachmentContentRequest;
use App\Jobs\ProcessAttachmentContent;
use App\Models\Attachment;
use Illuminate\Http\Response;
use RuntimeException;
use Throwable;

class AttachmentContentController extends Controller
{
    public function store(StoreAttachmentContentRequest $request, Attachment $attachment): Response
    {
        // Atomic claim; a Folder or Tombstone never matches.
        $path = $attachment->pendingPath();
        $claimed = Attachment::query()
            ->whereKey($attachment->getKey())
            ->where('status', AttachmentStatus::AWAITING_UPLOAD)
            ->toBase()
            ->update(['status' => AttachmentStatus::PENDING, 'path' => $path]);

        abort_if($claimed === 0, Response::HTTP_CONFLICT, 'This attachment is not awaiting its content.');

        try {
            if (! $request->file('file')->storeAs(dirname($path), basename($path), 'local')) {
                throw new RuntimeException("Cannot store {$path}.");
            }
        } catch (Throwable $exception) {
            Attachment::query()
                ->whereKey($attachment->getKey())
                ->toBase()
                ->update(['status' => AttachmentStatus::AWAITING_UPLOAD, 'path' => null]);

            throw $exception;
        }

        ProcessAttachmentContent::dispatch($attachment);

        return response()->noContent(Response::HTTP_ACCEPTED);
    }
}
