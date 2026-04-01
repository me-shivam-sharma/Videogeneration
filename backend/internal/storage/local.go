package storage

import (
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

// LocalStorage implements Provider using the local filesystem.
type LocalStorage struct {
	basePath string
}

// NewLocalStorage creates a new LocalStorage rooted at basePath,
// creating the directory if it does not already exist.
func NewLocalStorage(basePath string) *LocalStorage {
	if err := os.MkdirAll(basePath, 0755); err != nil {
		// Non-fatal at construction time; individual operations will surface errors.
		_ = err
	}
	return &LocalStorage{basePath: basePath}
}

// Save writes the contents of reader to basePath/path, creating any
// intermediate directories as needed.
func (l *LocalStorage) Save(_ context.Context, path string, reader io.Reader) error {
	dest := filepath.Join(l.basePath, filepath.FromSlash(path))
	if err := os.MkdirAll(filepath.Dir(dest), 0755); err != nil {
		return fmt.Errorf("storage: create directories: %w", err)
	}
	f, err := os.Create(dest)
	if err != nil {
		return fmt.Errorf("storage: create file: %w", err)
	}
	defer f.Close()
	if _, err := io.Copy(f, reader); err != nil {
		return fmt.Errorf("storage: write file: %w", err)
	}
	return nil
}

// Get opens basePath/path for reading.
func (l *LocalStorage) Get(_ context.Context, path string) (io.ReadCloser, error) {
	dest := filepath.Join(l.basePath, filepath.FromSlash(path))
	f, err := os.Open(dest)
	if err != nil {
		return nil, fmt.Errorf("storage: open file: %w", err)
	}
	return f, nil
}

// Delete removes basePath/path from the filesystem.
func (l *LocalStorage) Delete(_ context.Context, path string) error {
	dest := filepath.Join(l.basePath, filepath.FromSlash(path))
	if err := os.Remove(dest); err != nil {
		return fmt.Errorf("storage: delete file: %w", err)
	}
	return nil
}

// GetURL returns the relative URL that the static file handler will serve
// for the given path.
func (l *LocalStorage) GetURL(_ context.Context, path string) (string, error) {
	return "/media/" + path, nil
}
