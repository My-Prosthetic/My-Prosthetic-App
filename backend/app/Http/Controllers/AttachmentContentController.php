<?php

namespace App\Http\Controllers;

use App\Enums\AttachmentStatus;
use App\Http\Requests\StoreAttachmentContentRequest;
use App\Jobs\ProcessAttachmentContent;
use App\Models\Attachment;
use App\Support\ContentCipher;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Symfony\Component\HttpFoundation\StreamedResponse;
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

    public function show(Attachment $attachment, ContentCipher $cipher): StreamedResponse
    {
        abort_if(
            $attachment->trashed() || $attachment->status !== AttachmentStatus::READY,
            Response::HTTP_CONFLICT,
            'The content of this attachment is not available.',
        );

        $chunks = $cipher->decrypt(Storage::disk('local')->path((string) $attachment->path));
        // Content-Disposition rejects slashes.
        $filename = str_replace(['/', '\\'], '_', $attachment->name.$attachment->extension);

        return response()->streamDownload(function () use ($chunks): void {
            foreach ($chunks as $chunk) {
                echo $chunk;
            }
        }, $filename, [
            'Content-Type' => $attachment->mime_type ?? 'application/octet-stream',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
